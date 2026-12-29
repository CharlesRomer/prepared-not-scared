// Meta Conversions API: server copy of CompleteRegistration with the same event_id as the browser pixel,
// so Meta deduplicates the pair. Never blocks or fails a registration; never logs the token.
const crypto = require('crypto');
const sha256 = v => crypto.createHash('sha256').update(v).digest('hex');
const E164 = /^\+[1-9]\d{7,14}$/;

function buildEvent(d, headers) {
  const h = k => headers[k] || headers[k.toLowerCase()] || '';
  const email = String(d.email || '').trim().toLowerCase();
  const phone = E164.test(String(d.phone || '').trim()) ? String(d.phone).replace(/\D/g, '') : '';
  const fn = String(d.first_name || '').trim().toLowerCase();
  const ln = String(d.last_name || '').trim().toLowerCase();
  const ip = h('x-nf-client-connection-ip') || String(h('x-forwarded-for')).split(',')[0].trim();
  const user_data = {};
  if (ip) user_data.client_ip_address = ip;
  if (h('user-agent')) user_data.client_user_agent = h('user-agent');
  if (email) user_data.em = [sha256(email)];
  if (phone) user_data.ph = [sha256(phone)];
  if (fn) user_data.fn = [sha256(fn)];
  if (ln) user_data.ln = [sha256(ln)];
  if (d.fbp) user_data.fbp = String(d.fbp).slice(0, 200);
  if (d.fbc) user_data.fbc = String(d.fbc).slice(0, 500);
  return {
    event_name: 'CompleteRegistration',
    event_time: Math.floor(Date.now() / 1000),
    event_id: String(d.meta_event_id).slice(0, 99),
    action_source: 'website',
    event_source_url: String(d.page_url || 'https://preparednotscared.org/').slice(0, 1000),
    user_data,
    custom_data: { content_name: 'pns2027' },
  };
}

// The datasets we send to: Dr. Stella's (META_DATASET_ID/META_CAPI_TOKEN) and, when set, the Goshen one
// (META_DATASET_ID_2/META_CAPI_TOKEN_2). Same event, same event_id to each; each dataset dedups against its own pixel.
function targets(env) {
  return [[env.META_DATASET_ID, env.META_CAPI_TOKEN], [env.META_DATASET_ID_2, env.META_CAPI_TOKEN_2]]
    .filter(([dataset, token]) => dataset && token).map(([dataset, token]) => ({ dataset, token }));
}
async function post(body, { dataset, token }, label) {
  const r = await fetch(`https://graph.facebook.com/v21.0/${encodeURIComponent(dataset)}/events?access_token=${encodeURIComponent(token)}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(4000),
  });
  const text = await r.text();
  if (r.ok) { console.log(label, 'Meta CAPI', dataset, r.status, text.slice(0, 200)); return true; }
  console.error(label, 'Meta CAPI error', dataset, r.status, text.slice(0, 400));
  module.exports.lastError = `${dataset} ${r.status} ${text.slice(0, 160)}`;
  return false;
}
// 'ok' = every configured dataset accepted it, 'failed' = at least one didn't, 'skipped' = nothing configured / not applicable.
async function sendAll(body, env, label) {
  const t = targets(env);
  module.exports.lastResults = datasetStatus(env);
  if (!t.length) return 'skipped';
  module.exports.lastError = '';
  const results = await Promise.all(t.map(x => post(body, x, label).catch(e => { console.error(label, 'Meta CAPI failed', x.dataset, e.message); module.exports.lastError = `${x.dataset} ${e.name === 'TimeoutError' ? 'timeout' : e.message}`.slice(0, 200); return false; })));
  t.forEach((x, i) => { module.exports.lastResults[x.dataset] = results[i] ? 'ok' : 'failed'; });
  return results.every(Boolean) ? 'ok' : 'failed';
}
// Per dataset, before sending: 'ready' (id + token), 'no token' (id only). Datasets with no id are left out.
// Lets a function response show that every configured dataset was attempted (and which one is waiting for its token).
function datasetStatus(env) {
  const out = {};
  [[env.META_DATASET_ID, env.META_CAPI_TOKEN], [env.META_DATASET_ID_2, env.META_CAPI_TOKEN_2]].forEach(([d, t]) => { if (d) out[d] = t ? 'ready' : 'no token'; });
  return out;
}

async function sendCompleteRegistration(d, headers, env = process.env) {
  if (!targets(env).length) return 'skipped';
  if (d.internal === true || d.internal === 'true') return 'skipped'; // team/test browser (?internal=1)
  if (!d.meta_event_id) return 'skipped';                            // no shared ID -> can't deduplicate
  const body = { data: [buildEvent(d, headers)] };
  if (env.META_TEST_EVENT_CODE) body.test_event_code = env.META_TEST_EVENT_CODE;
  return sendAll(body, env, 'register:');
}

// Server copy of a Purchase (Whop webhook). event_id = "vip_<payment id>", the same ID the browser Purchase uses on
// /confirmed?vip=1 (it reads the payment id from Whop's redirect), so Meta counts one sale. Never logs the token.
// value 0 (promo / test order) is never live traffic: with META_PURCHASE_TEST_CODE set (purchase-only, can stay set
// for good) it goes to Events Manager > Test events; without it nothing is sent ('skipped'). Never a $47 sale.
// META_TEST_EVENT_CODE (every CAPI event, registrations included) keeps its old meaning and is NOT for production
// while ads run (PM, Dec 25).
async function sendPurchase({ email, value, eventId, contentName, ip, ua }, env = process.env) {
  if (!targets(env).length || !email || !eventId) return 'skipped';
  const zero = !(value > 0);
  if (zero && !env.META_PURCHASE_TEST_CODE) return 'skipped';
  const user_data = { em: [sha256(String(email).trim().toLowerCase())] };
  if (ip) user_data.client_ip_address = ip;
  if (ua) user_data.client_user_agent = ua;
  const body = { data: [{ event_name: 'Purchase', event_time: Math.floor(Date.now() / 1000), event_id: String(eventId).slice(0, 99),
    action_source: 'website', event_source_url: 'https://preparednotscared.org/confirmed', user_data,
    custom_data: { value, currency: 'USD', content_name: contentName } }] };
  if (zero) body.test_event_code = env.META_PURCHASE_TEST_CODE;
  else if (env.META_TEST_EVENT_CODE) body.test_event_code = env.META_TEST_EVENT_CODE;
  return sendAll(body, env, 'whop:');
}

module.exports = { datasetStatus, sendCompleteRegistration, sendPurchase, buildEvent, sha256, lastError: '' };
