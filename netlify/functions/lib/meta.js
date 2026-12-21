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

async function sendCompleteRegistration(d, headers, env = process.env) {
  const dataset = env.META_DATASET_ID, token = env.META_CAPI_TOKEN;
  if (!dataset || !token) return 'skipped';
  if (d.internal === true || d.internal === 'true') return 'skipped'; // team/test browser (?internal=1)
  if (!d.meta_event_id) return 'skipped';                            // no shared ID -> can't deduplicate
  try {
    const body = { data: [buildEvent(d, headers)] };
    if (env.META_TEST_EVENT_CODE) body.test_event_code = env.META_TEST_EVENT_CODE;
    const r = await fetch(`https://graph.facebook.com/v21.0/${encodeURIComponent(dataset)}/events?access_token=${encodeURIComponent(token)}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(4000),
    });
    const text = await r.text();
    if (r.ok) { console.log('register: Meta CAPI', r.status, text.slice(0, 200)); return 'ok'; }
    console.error('register: Meta CAPI error', r.status, text.slice(0, 400));
  } catch (e) {
    console.error('register: Meta CAPI failed', e.message);
  }
  return 'failed';
}

// Server copy of a Purchase (Whop webhook). event_id = "vip_<payment id>", the same ID the browser Purchase uses on
// /confirmed?vip=1 (it reads the payment id from Whop's redirect), so Meta counts one sale. Never logs the token.
async function sendPurchase({ email, value, eventId, contentName, ip, ua }, env = process.env) {
  const dataset = env.META_DATASET_ID, token = env.META_CAPI_TOKEN;
  if (!dataset || !token || !email || !eventId) return 'skipped';
  const user_data = { em: [sha256(String(email).trim().toLowerCase())] };
  if (ip) user_data.client_ip_address = ip;
  if (ua) user_data.client_user_agent = ua;
  const body = { data: [{ event_name: 'Purchase', event_time: Math.floor(Date.now() / 1000), event_id: String(eventId).slice(0, 99),
    action_source: 'website', event_source_url: 'https://preparednotscared.org/confirmed', user_data,
    custom_data: { value, currency: 'USD', content_name: contentName } }] };
  if (env.META_TEST_EVENT_CODE) body.test_event_code = env.META_TEST_EVENT_CODE;
  try {
    const r = await fetch(`https://graph.facebook.com/v21.0/${encodeURIComponent(dataset)}/events?access_token=${encodeURIComponent(token)}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(4000),
    });
    if (r.ok) return 'ok';
    console.error('whop: Meta CAPI Purchase error', r.status, (await r.text()).slice(0, 300));
  } catch (e) { console.error('whop: Meta CAPI Purchase failed', e.message); }
  return 'failed';
}

module.exports = { sendCompleteRegistration, sendPurchase, buildEvent, sha256 };
