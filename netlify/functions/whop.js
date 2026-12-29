// Whop purchase webhook -> GHL tag. The one thing a paid order must do on our side: tag the buyer in the PNS
// sub-account so the CRM workflows (VIP welcome, VIP reminders, buyer suppression) pick them up.
//
// Whop sends Standard Webhooks: headers webhook-id, webhook-timestamp, webhook-signature ("v1,<base64 HMAC-SHA256>"
// over "<id>.<timestamp>.<raw body>"). Some guides say the key is the full secret string as-is, the spec says base64 of
// the part after the prefix: we accept either, so a correct secret always works.
//
// Env (all set in Netlify, never in git):
//   WHOP_WEBHOOK_SECRET         the webhook's secret from the Whop dashboard. Unset = function answers 503 (off).
//   WHOP_VIP_IDS                comma list of Whop product / plan ids that mean the $47 VIP  -> tag pns2027-vip
//   WHOP_PACK_IDS               comma list for the Prepare Pack                               -> tag pns2027-pack-buyer
//   WHOP_PRODUCT_TAGS           extra tiers, "prod_a:pns2027-training-buyer,prod_b:pns2027-ft-buyer" -> that tag
//   GHL_PIT_PNS (or GHL_PIT), GHL_LOCATION_ID   same as the register function
// Unknown product + amount 47 = VIP (so a first test still works before the ids are filled in); anything else = logged, 200.
const crypto = require('crypto');
const ghl = require('./lib/ghl');
const meta = require('./lib/meta');
// PostHog public project key (the same one the pages use; public by design). The buyer is the same person the pages
// identified: 'e_' + the first 32 hex of SHA-256(email), so the purchase joins their page funnel.
const POSTHOG_KEY_DEFAULT = 'phc_X4yMXtjgnMJuJ9uGEOTsM4iYtha4OdWSpcJSLrgDA0m';
async function posthogPurchase(order, tag, env, extra = {}) {
  const key = env.POSTHOG_PUBLIC_KEY || POSTHOG_KEY_DEFAULT;
  if (!key || !order.email || typeof fetch !== 'function') return 'skipped';
  const id = 'e_' + crypto.createHash('sha256').update(order.email).digest('hex').slice(0, 32);
  try {
    const r = await fetch((env.POSTHOG_HOST || 'https://us.i.posthog.com') + '/i/v0/e/', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(2500),
      body: JSON.stringify({ api_key: key, event: tag === 'pns2027-vip' ? 'vip_purchased' : tag === 'pns2027-pack-buyer' ? 'pack_purchased' : 'tier_purchased', distinct_id: id,
        properties: Object.assign({ project: 'pns2027', source: 'whop_webhook', value: tag === 'pns2027-vip' ? 47 : 997, payment_id: order.receipt }, extra) }),
    });
    return r.ok ? 'ok' : 'error';
  } catch (e) { return 'error'; }
}

const PNS_LOCATION_DEFAULT = 'TVXBIkNqrQ4ZS0UvnoKk';
const TOLERANCE_S = 5 * 60;
const PAID_EVENTS = new Set(['payment.succeeded', 'payment_succeeded', 'membership.went_valid', 'membership_went_valid']);
const json = (statusCode, o) => ({ statusCode, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(o) });

function keys(secret) {
  const out = [Buffer.from(secret, 'utf8')];
  const bare = secret.replace(/^(whsec_|ws_)/, '');
  if (/^[A-Za-z0-9+/=]+$/.test(bare)) { try { const b = Buffer.from(bare, 'base64'); if (b.length) out.push(b); } catch (e) { /* not base64 */ } }
  return out;
}

function verify(raw, h, secret, now = Date.now()) {
  const id = h['webhook-id'], ts = h['webhook-timestamp'], sig = h['webhook-signature'];
  if (!id || !ts || !sig) return 'missing signature headers';
  if (Math.abs(now / 1000 - Number(ts)) > TOLERANCE_S) return 'timestamp too old';
  const given = String(sig).split(' ').map(s => s.split(',')).filter(p => p[0] === 'v1').map(p => Buffer.from(p[1] || '', 'base64'));
  const msg = `${id}.${ts}.${raw}`;
  for (const k of keys(secret)) {
    const want = crypto.createHmac('sha256', k).update(msg).digest();
    if (given.some(g => g.length === want.length && crypto.timingSafeEqual(g, want))) return '';
  }
  return 'bad signature';
}

// The payload layout isn't documented in one place: look in the usual spots.
function pick(o, paths) {
  for (const p of paths) { const v = p.split('.').reduce((a, k) => (a == null ? a : a[k]), o); if (v != null && v !== '') return v; }
  return '';
}
function readOrder(ev) {
  const d = ev.data || ev;
  const email = String(pick(d, ['user.email', 'email', 'member.email', 'customer.email', 'customer_email', 'billing_details.email', 'membership.user.email'])).trim().toLowerCase();
  const ids = ['product.id', 'product_id', 'plan.id', 'plan_id', 'access_pass.id', 'membership.product.id', 'membership.plan.id']
    .map(p => String(pick(d, [p]))).filter(Boolean);
  const amountRaw = pick(d, ['final_amount', 'total', 'amount', 'subtotal', 'usd_total']);
  const amount = amountRaw === '' || isNaN(Number(amountRaw)) ? null : Number(amountRaw); // null = Whop sent no amount; 0 = a free (promo) order
  const name = String(pick(d, ['user.name', 'billing_details.name', 'member.name'])).trim();
  return { email, ids, amount, name, receipt: String(pick(d, ['id', 'receipt_id', 'payment_id'])) };
}
const list = v => String(v || '').split(',').map(s => s.trim()).filter(Boolean);
// Whop's payment fields are dollars in the payloads we have seen (final_amount: 47), but some Whop objects use cents.
// Rule (PM, Dec 25): treat a number as cents ONLY when amount/100 is one of our list prices and the amount itself isn't.
// So 47 -> 47, 4700 -> 47, 4000 -> $4,000 (3-day training), 400000 -> 4000, 7500 -> $7,500 (Full Throttle), 750000 -> 7500.
const LIST_PRICES = [47, 997, 4000, 7500];
function toDollars(a) {
  if (LIST_PRICES.includes(a)) return a;
  if (Number.isInteger(a) && a % 100 === 0 && LIST_PRICES.includes(a / 100)) return a / 100;
  return a;
}
// Extra tiers (the $4,000 training, the $7,500 Full Throttle, …): WHOP_PRODUCT_TAGS = "prod_a:pns2027-training-buyer,prod_b:pns2027-ft-buyer".
function tierTags(env) {
  const out = {};
  list(env.WHOP_PRODUCT_TAGS).forEach(p => { const i = p.indexOf(':'); if (i > 0) out[p.slice(0, i).trim()] = p.slice(i + 1).trim(); });
  return out;
}
function tagFor(order, env) {
  const tiers = tierTags(env);
  const t = order.ids.map(i => tiers[i]).find(Boolean);
  if (t) return t;
  if (order.ids.some(i => list(env.WHOP_PACK_IDS).includes(i))) return 'pns2027-pack-buyer';
  if (order.ids.some(i => list(env.WHOP_VIP_IDS).includes(i))) return 'pns2027-vip';
  // cents or dollars
  if (order.amount === 47 || order.amount === 4700) return 'pns2027-vip';
  return '';
}

async function handle(event, env = process.env, now = Date.now()) {
  if (event.httpMethod !== 'POST') return json(405, { ok: false });
  if (!env.WHOP_WEBHOOK_SECRET) return json(503, { ok: false, error: 'off' });
  const raw = event.isBase64Encoded ? Buffer.from(event.body || '', 'base64').toString('utf8') : (event.body || '');
  const h = {}; Object.keys(event.headers || {}).forEach(k => { h[k.toLowerCase()] = event.headers[k]; });
  const bad = verify(raw, h, env.WHOP_WEBHOOK_SECRET, now);
  if (bad) { console.warn('whop: rejected,', bad); return json(401, { ok: false }); }
  let ev; try { ev = JSON.parse(raw); } catch (e) { return json(400, { ok: false }); }
  const type = String(ev.type || ev.action || ev.event || '');
  if (!PAID_EVENTS.has(type)) return json(200, { ok: true, ignored: type });
  const order = readOrder(ev);
  const tag = tagFor(order, env);
  const vip = tag === 'pns2027-vip';
  const product = vip ? 'vip' : tag === 'pns2027-pack-buyer' ? 'pack' : tag.replace(/^pns2027-/, '').replace(/-buyer$/, ''); // vip | pack | training | ft …
  // What the sale is worth, for Meta: Whop's amount (dollars; 4700-style cents are divided), or the list price when
  // Whop sends none. A $0 promo/test order stays 0 and is never reported as a $47 sale (meta.sendPurchase).
  const value = order.amount == null ? (vip ? 47 : 997) : toDollars(order.amount);
  if (!order.email || !tag) { console.warn('whop: paid event not matched', JSON.stringify({ type, hasEmail: !!order.email, ids: order.ids, amount: order.amount })); return json(200, { ok: true, matched: false }); }
  const token = env.GHL_PIT_PNS || env.GHL_PIT;
  if (!token) return json(500, { ok: false, error: 'no GHL token' });
  const api = ghl.client({ token, locationId: env.GHL_LOCATION_ID || PNS_LOCATION_DEFAULT, deadline: now + 8000 });
  try {
    // Email only: never overwrite the name/phone the person registered with, and never send tags on the upsert
    // (it can replace the existing list, e.g. drop pns2027-registered). The tag goes on with addTags.
    const c = await api.upsert({ email: order.email });
    const id = c.id;
    // A buyer we never saw register (bought from a link that skipped the form, or another email): still tagged as a buyer,
    // plus pns2027-buyer-unmatched so the CRM can reconcile. Never dropped (PM, Dec 29).
    const unmatched = !c.tags.includes('pns2027-registered');
    if (unmatched) console.warn('whop: buyer email has no registration', order.email, tag);
    await api.addTags(id, [tag].concat(unmatched ? ['pns2027-buyer-unmatched'] : []));
    // Buyer fields on the contact (latest paid order + one timestamp per tier) and the ad the person came from (first
    // + latest, as GHL holds them), which also goes on the PostHog purchase event. Field writes never block the 200.
    const paidAt = new Date(now).toISOString();
    let ids = {}, ad = {};
    try {
      ids = await api.fieldIds();
      // pns_buy_* = the latest paid order; pns_<product>_* = that product's own order (vip / pack / a tier from
      // WHOP_PRODUCT_TAGS), so a VIP-then-training buyer keeps both. Fields GHL doesn't have are skipped.
      const buy = { pns_buy_product: product, pns_buy_amount: String(value), pns_buy_at: paidAt, pns_buy_payment_id: order.receipt };
      const p = product.replace(/[^a-z0-9]+/gi, '_').toLowerCase();
      buy['pns_' + p + '_paid_at'] = paidAt; buy['pns_' + p + '_amount'] = String(value); buy['pns_' + p + '_payment_id'] = order.receipt;
      const [got] = await Promise.all([api.getContact(id, ids), api.updateFields(id, ghl.customFields(ids, buy))]);
      const F = got.fields || {};
      ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'ad_id', 'adset_id', 'placement'].forEach(k => {
        if (F['pns_' + k]) ad[k] = F['pns_' + k];
        if (F['pns_first_' + k]) ad['first_' + k] = F['pns_first_' + k];
      });
      if (F.pns_first_registered_at) ad.first_registered_at = F.pns_first_registered_at;
    } catch (e) { console.error('whop: buyer fields / ad lookup failed (tag is on)', e.message); }
    // Meta Purchase, server copy (deduplicated with the browser's by the shared "vip_<payment id>" ID). Never blocks the 200.
    const m = order.receipt ? await meta.sendPurchase({ email: order.email, value, eventId: (vip ? 'vip_' : product + '_') + order.receipt,
      contentName: 'pns2027_' + product }, env) : 'skipped';
    const metaError = m === 'failed' ? String(meta.lastError || '') : '';
    if (!order.receipt) console.warn('whop: no payment id in the event, Meta Purchase skipped', type);
    // PostHog carries the Meta outcome (meta / meta_error / value) and the person's ad (first + latest), so every buyer
    // can be read back to the exact ad without the function logs.
    const ph = env.POSTHOG_OFF ? 'skipped' : await posthogPurchase(order, tag, env, Object.assign({ meta: m, meta_error: metaError, value, event_type: type, product, unmatched, ghl_contact_id: id }, ad));
    return json(200, { ok: true, tag, unmatched: unmatched || undefined, meta: m, meta_error: metaError || undefined, value, posthog: ph });
  } catch (e) {
    console.error('whop: GHL failed', e.message);
    return json(502, { ok: false }); // non-2xx -> Whop retries
  }
}

exports.handler = event => handle(event);
exports._test = { handle, verify, readOrder, tagFor, toDollars, tierTags };
