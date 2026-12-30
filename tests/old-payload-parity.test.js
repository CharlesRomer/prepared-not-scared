// Old tabs across the deploy (PM, Dec 30): a visitor with the OLD home page (main@209606d funnel.js, sms_v3 consent) or the
// OLD /confirmed page open submits after the new build is live. The new register.js must do to GHL exactly what live
// main does: same upsert body (same custom field ids and values: pns_sms_consent* for sms_v3, pns_whatsapp_consent*),
// same tags, same follow-up calls. Payload shapes below are main's exact key sets (site/funnel/funnel.js at 209606d).
// MAIN_DIR = checkout of main (default /tmp/mainwt); the comparison is skipped if it is missing.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { mockFetch, ghlRoutes, post } = require('./helpers');

const MAIN = process.env.MAIN_DIR || '/tmp/mainwt';
const HERE = path.join(__dirname, '..');
const hasMain = fs.existsSync(path.join(MAIN, 'netlify/functions/register.js'));
const ENV = { GHL_PIT_PNS: 'tok', META_DATASET_ID: '123', META_CAPI_TOKEN: 'sekret', SEND_CONFIRMATION_EMAIL: '1' };
const ENV_KEYS = ['GHL_PIT', 'GHL_PIT_PNS', 'GHL_LOCATION_ID', 'SEND_CONFIRMATION_EMAIL', 'META_DATASET_ID', 'META_CAPI_TOKEN', 'META_DATASET_ID_2', 'META_CAPI_TOKEN_2', 'META_TEST_EVENT_CODE', 'CDR_SYNC_ENABLED', 'GHL_PIT_CDR', 'GHL_CDR_LOCATION_ID', 'DEPLOY_PRIME_URL'];
function load(dir) {
  ENV_KEYS.forEach(k => delete process.env[k]); Object.assign(process.env, ENV);
  for (const k of Object.keys(require.cache)) if (k.startsWith(path.join(dir, 'netlify/'))) delete require.cache[k];
  return require(path.join(dir, 'netlify/functions/register')).handler;
}
const quiet = () => { const e = console.error, l = console.log; console.error = () => {}; console.log = () => {}; return () => { console.error = e; console.log = l; }; };

// main@209606d home form payload, exactly its keys (data = {...}; ATTR_KEYS appended), sms box ticked (sms_v3)
const NOW = '2026-12-30T08:00:00.000Z';
const OLD_SMS_TEXT = 'Yes, text me. I agree to receive recurring automated text messages from PRGN Live Events LLC about Prepared, Not Scared 2027 at the number provided, including event reminders and event updates. Consent is not a condition of registration or purchase. Message frequency varies. Msg & data rates may apply. Reply STOP to opt out, HELP for help. See our Privacy Policy and Terms.';
const OLD_WA_TEXT = 'Yes, message me on WhatsApp. (whatsapp_v2 wording)';
function oldHome(over = {}) {
  const d = {
    first_name: 'Old', last_name: 'Tab', full_name: 'Old Tab', email: 'old-tab@example.com',
    phone_raw: '201 555 0150', phone: '+12015550150', phone_country: 'us',
    sms_consent: true, sms_consent_at: NOW, sms_consent_version: 'sms_v3', sms_consent_text: OLD_SMS_TEXT,
    whatsapp_consent: false, whatsapp_consent_at: '', whatsapp_consent_version: '', whatsapp_consent_text: '',
    consent_boxes_shown: 'sms',
    page_url: 'https://preparednotscared.org/?utm_source=facebook&utm_campaign=PNS-018', timezone: 'America/Chicago', registered_at: NOW,
    hero_variant: 'control',
    meta_event_id: 'reg_old_tab_1', fbp: 'fb.1.1.2', fbc: '',
    internal: false, company: '',
    utm_source: 'facebook', utm_medium: 'paid', utm_campaign: 'PNS-018', utm_content: 'c1', utm_term: '', utm_id: '120', fbclid: 'x', ad_id: '9', adset_id: '8', placement: 'feed',
  };
  // no `event` key: main's home form never sent one (defaults to registration); no sms_offers_* keys exist in that build
  return Object.assign(d, over);
}
// main@209606d /confirmed second-chance payload (messaging_optin), exactly its keys
function oldOptin(ch = 'sms') {
  const d = { event: 'messaging_optin', email: 'old-tab@example.com', phone: '+12015550150', phone_country: ch === 'sms' ? 'us' : 'gb', page_url: 'https://preparednotscared.org/confirmed', internal: false, company: '' };
  d[ch + '_consent'] = true; d[ch + '_consent_at'] = NOW; d[ch + '_consent_version'] = ch === 'sms' ? 'sms_v3' : 'whatsapp_v2'; d[ch + '_consent_text'] = ch === 'sms' ? OLD_SMS_TEXT : OLD_WA_TEXT;
  return d;
}

// Every call that is not Meta (Meta parity is tests/meta-parity.test.js), as GHL would see it: method, path, body.
const ghlCalls = f => f.calls.filter(c => !/graph\.facebook\.com/.test(c.url)).map(c => ({ m: c.method, url: c.url.replace(/^https?:\/\/[^/]+/, ''), body: c.body }));
async function run(dir, body, routes) {
  const h = load(dir); const f = mockFetch(routes); global.fetch = f;
  const q = quiet(); const r = await post(h, body, { 'x-forwarded-for': '203.0.113.9', 'user-agent': 'UA' }); q();
  return { status: r.statusCode, ghl: r.body.ghl, calls: ghlCalls(f) };
}
const CASES = [
  ['old home tab, sms box ticked (sms_v3), new contact', oldHome(), () => ghlRoutes()],
  ['old home tab, sms box ticked (sms_v3), repeat contact', oldHome(), () => ghlRoutes({ existingTags: ['pns2027', 'pns2027-registered'], isNew: false })],
  ['old home tab, WhatsApp ticked (whatsapp_v2)', oldHome({ phone_country: 'gb', phone: '+447700900123', sms_consent: false, sms_consent_at: '', sms_consent_version: '', sms_consent_text: '', whatsapp_consent: true, whatsapp_consent_at: NOW, whatsapp_consent_version: 'whatsapp_v2', whatsapp_consent_text: OLD_WA_TEXT, consent_boxes_shown: 'whatsapp' }), () => ghlRoutes()],
  ['old home tab, no box ticked, no phone', oldHome({ phone_raw: '', phone: '', phone_country: '', sms_consent: false, sms_consent_at: '', sms_consent_version: '', sms_consent_text: '', consent_boxes_shown: 'both' }), () => ghlRoutes()],
  ['old home tab, internal', oldHome({ internal: true }), () => ghlRoutes()],
  ['old /confirmed tab, texts (sms_v3)', oldOptin('sms'), () => ghlRoutes()],
  ['old /confirmed tab, WhatsApp (whatsapp_v2)', oldOptin('whatsapp'), () => ghlRoutes()],
];

test('old-tab payloads (main@209606d home + /confirmed shapes): the new register.js makes the same GHL calls as main', { skip: !hasMain && 'no main checkout at ' + MAIN }, async () => {
  for (const [name, body, routes] of CASES) {
    const a = await run(MAIN, body, routes());
    const b = await run(HERE, body, routes());
    assert.equal(b.status, a.status, name); assert.equal(b.ghl, a.ghl, name);
    assert.deepEqual(b.calls, a.calls, 'GHL calls differ from main: ' + name);
  }
  // and what that means, spelled out for the sms_v3 home case: old fields + the old tag, nothing in the v5 fields
  const f = mockFetch(ghlRoutes()); global.fetch = f; const h = load(HERE); const q = quiet(); await post(h, oldHome()); q();
  const up = f.calls.find(c => c.url.endsWith('/contacts/upsert'));
  const cf = Object.fromEntries(up.body.customFields.map(x => [x.id, x.field_value]));
  assert.equal(cf.f_sms, 'true'); assert.equal(cf.f_sms_v, 'sms_v3'); assert.equal(cf.f_sms_at, NOW); assert.equal(cf.f_sms_text, OLD_SMS_TEXT); assert.equal(cf.f_sms_page, oldHome().page_url);
  for (const k of ['f_events', 'f_events_v', 'f_events_at', 'f_events_text', 'f_events_page', 'f_offers', 'f_offers_v']) assert.equal(cf[k], undefined, k);
  const tags = f.calls.find(c => /\/contacts\/c1\/tags$/.test(c.url)).body.tags;
  assert.ok(tags.includes('pns2027-sms-optin')); assert.ok(!tags.includes('pns2027-sms-offers'));
  ENV_KEYS.forEach(k => delete process.env[k]);
});
