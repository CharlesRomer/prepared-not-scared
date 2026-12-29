const test = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const { mockFetch } = require('./helpers');
const { handle, verify, tagFor, readOrder } = require('../netlify/functions/whop')._test;

const SECRET = 'ws_' + 'a'.repeat(40);
const sign = (body, { id = 'msg_1', ts = Math.floor(Date.now() / 1000), key = Buffer.from(SECRET, 'utf8') } = {}) => ({
  'webhook-id': id, 'webhook-timestamp': String(ts),
  'webhook-signature': 'v1,' + crypto.createHmac('sha256', key).update(`${id}.${ts}.${body}`).digest('base64'),
});
const env = { WHOP_WEBHOOK_SECRET: SECRET, GHL_PIT_PNS: 'tok', WHOP_VIP_IDS: 'prod_vip', WHOP_PACK_IDS: 'prod_pack' };
const ev = (data, type = 'payment.succeeded') => JSON.stringify({ type, data });
function ghlMock() {
  return mockFetch([
    [['POST', /\/contacts\/upsert/], () => ({ json: { contact: { id: 'c1', tags: ['pns2027-registered'] } } })],
    [['POST', /\/contacts\/c1\/tags/], () => ({ json: {} })],
  ]);
}

test('off without a secret', async () => {
  const r = await handle({ httpMethod: 'POST', body: '{}', headers: {} }, {});
  assert.equal(r.statusCode, 503);
});

test('rejects a bad or old signature', async () => {
  const body = ev({ user: { email: 'a@b.co' }, product: { id: 'prod_vip' } });
  assert.equal((await handle({ httpMethod: 'POST', body, headers: sign(body, { key: Buffer.from('wrong') }) }, env)).statusCode, 401);
  assert.equal((await handle({ httpMethod: 'POST', body, headers: sign(body, { ts: Math.floor(Date.now() / 1000) - 3600 }) }, env)).statusCode, 401);
  assert.equal(verify(body, {}, SECRET), 'missing signature headers');
});

test('accepts the base64-decoded key form too', () => {
  const sec = 'whsec_' + Buffer.from('k'.repeat(24)).toString('base64');
  const body = '{}';
  const h = sign(body, { key: Buffer.from('k'.repeat(24)) });
  assert.equal(verify(body, h, sec), '');
});

test('VIP purchase: upsert by email only, then add pns2027-vip', async () => {
  const f = ghlMock(); global.fetch = f;
  const body = ev({ id: 'pay_1', user: { email: 'Ann@Example.com', name: 'Ann Lee' }, product: { id: 'prod_vip' }, final_amount: 47 });
  const r = await handle({ httpMethod: 'POST', body, headers: sign(body) }, env);
  assert.equal(r.statusCode, 200);
  assert.equal(JSON.parse(r.body).tag, 'pns2027-vip');
  const up = f.calls.find(c => /upsert/.test(c.url));
  assert.deepEqual(Object.keys(up.body).sort(), ['email', 'locationId']);
  assert.equal(up.body.email, 'ann@example.com');
  assert.deepEqual(f.calls.find(c => /\/tags/.test(c.url)).body, { tags: ['pns2027-vip'] });
});

test('Pack id wins; unknown $47 counts as VIP; other amounts are not tagged', () => {
  assert.equal(tagFor(readOrder({ data: { product_id: 'prod_pack', final_amount: 47 } }), env), 'pns2027-pack-buyer');
  assert.equal(tagFor(readOrder({ data: { plan: { id: 'plan_x' }, final_amount: 4700 } }), env), 'pns2027-vip');
  assert.equal(tagFor(readOrder({ data: { plan: { id: 'plan_x' }, final_amount: 997 } }), env), '');
});

test('other event types are ignored with 200', async () => {
  const body = ev({}, 'membership.went_invalid');
  const r = await handle({ httpMethod: 'POST', body, headers: sign(body) }, env);
  assert.equal(r.statusCode, 200);
  assert.equal(JSON.parse(r.body).ignored, 'membership.went_invalid');
});

test('GHL failure returns 502 so Whop retries', async () => {
  global.fetch = mockFetch([[['POST', /\/contacts\/upsert/], () => ({ status: 500, json: {} })]]);
  const body = ev({ user: { email: 'a@b.co' }, product: { id: 'prod_vip' } });
  const r = await handle({ httpMethod: 'POST', body, headers: sign(body) }, env);
  assert.equal(r.statusCode, 502);
});

test('VIP purchase also sends a deduplicated Meta Purchase when Meta is configured', async () => {
  const f = mockFetch([
    [['POST', /\/contacts\/upsert/], () => ({ json: { contact: { id: 'c1' } } })],
    [['POST', /\/contacts\/c1\/tags/], () => ({ json: {} })],
    [['POST', /graph\.facebook\.com/], () => ({ json: { events_received: 1 } })],
  ]); global.fetch = f;
  const body = ev({ id: 'pay_9', user: { email: 'b@c.co' }, product: { id: 'prod_vip' } });
  const r = await handle({ httpMethod: 'POST', body, headers: sign(body) }, { ...env, META_DATASET_ID: 'ds', META_CAPI_TOKEN: 't' });
  assert.equal(JSON.parse(r.body).meta, 'ok');
  const m = f.calls.find(c => /graph\.facebook/.test(c.url)).body.data[0];
  assert.equal(m.event_name, 'Purchase'); assert.equal(m.event_id, 'vip_pay_9'); assert.equal(m.custom_data.value, 47);
});

// Dec 24: Charles's $0 promo VIP buys reached GHL and PostHog but Meta showed no Purchase. Rules now: real amount from
// Whop, $0 is never a $47 sale (test traffic only, with META_TEST_EVENT_CODE), Meta's outcome is reported + sent to PostHog.
function metaMock(metaStatus = 200) {
  const f = mockFetch([
    [['POST', /\/contacts\/upsert/], () => ({ json: { contact: { id: 'c1' } } })],
    [['POST', /\/contacts\/c1\/tags/], () => ({ json: {} })],
    [['POST', /graph\.facebook\.com/], () => (metaStatus === 200 ? { json: { events_received: 1 } } : { status: metaStatus, json: { error: { message: 'Invalid parameter' } } })],
    [['POST', /posthog\.com/], () => ({ json: { status: 1 } })],
  ]); global.fetch = f; return f;
}
const META = { ...env, META_DATASET_ID: 'ds', META_CAPI_TOKEN: 't' };

test('$0 promo order: tag yes, Meta Purchase skipped (no test code), PostHog says so', async () => {
  const f = metaMock();
  const body = ev({ id: 'pay_free', user: { email: 'z@c.co' }, product: { id: 'prod_vip' }, final_amount: 0 });
  const r = await handle({ httpMethod: 'POST', body, headers: sign(body) }, META);
  const j = JSON.parse(r.body);
  assert.equal(j.tag, 'pns2027-vip'); assert.equal(j.meta, 'skipped'); assert.equal(j.value, 0);
  assert.ok(!f.calls.some(c => /graph\.facebook/.test(c.url)), 'nothing sent to Meta');
  const ph = f.calls.find(c => /posthog/.test(c.url)).body;
  assert.equal(ph.event, 'vip_purchased'); assert.equal(ph.properties.meta, 'skipped'); assert.equal(ph.properties.value, 0);
});

test('$0 order with META_PURCHASE_TEST_CODE: sent as a test event with value 0; META_TEST_EVENT_CODE alone does not send it', async () => {
  let f = metaMock();
  const body = ev({ id: 'pay_free2', user: { email: 'z@c.co' }, product: { id: 'prod_vip' }, final_amount: 0 });
  let r = await handle({ httpMethod: 'POST', body, headers: sign(body) }, { ...META, META_PURCHASE_TEST_CODE: 'TEST123' });
  assert.equal(JSON.parse(r.body).meta, 'ok');
  const m = f.calls.find(c => /graph\.facebook/.test(c.url)).body;
  assert.equal(m.test_event_code, 'TEST123'); assert.equal(m.data[0].custom_data.value, 0); assert.equal(m.data[0].event_id, 'vip_pay_free2');
  f = metaMock();
  r = await handle({ httpMethod: 'POST', body, headers: sign(body) }, { ...META, META_TEST_EVENT_CODE: 'GLOBAL' });
  assert.equal(JSON.parse(r.body).meta, 'skipped'); assert.ok(!f.calls.some(c => /graph\.facebook/.test(c.url)));
  // a real sale is never tagged with the purchase test code
  f = metaMock();
  const paid = ev({ id: 'pay_p', user: { email: 'z@c.co' }, product: { id: 'prod_vip' }, final_amount: 47 });
  await handle({ httpMethod: 'POST', body: paid, headers: sign(paid) }, { ...META, META_PURCHASE_TEST_CODE: 'TEST123' });
  assert.equal(f.calls.find(c => /graph\.facebook/.test(c.url)).body.test_event_code, undefined);
});

test('cents vs dollars keyed on list prices: 4000 and 7500 stay dollars, 400000 / 750000 are cents', () => {
  const { toDollars } = require('../netlify/functions/whop')._test;
  for (const [a, want] of [[47, 47], [4700, 47], [997, 997], [99700, 997], [4000, 4000], [400000, 4000], [7500, 7500], [750000, 7500], [0, 0], [12.5, 12.5], [1234, 1234]]) assert.equal(toDollars(a), want, 'amount ' + a);
});

test('real amounts: 47 dollars and 4700 cents both become 47; no amount = list price', async () => {
  for (const [amt, want] of [[47, 47], [4700, 47], [undefined, 47], ['47.00', 47]]) {
    const f = metaMock();
    const d = { id: 'pay_a', user: { email: 'z@c.co' }, product: { id: 'prod_vip' } }; if (amt !== undefined) d.final_amount = amt;
    const body = ev(d);
    const r = await handle({ httpMethod: 'POST', body, headers: sign(body) }, META);
    assert.equal(JSON.parse(r.body).meta, 'ok', 'amt ' + amt);
    assert.equal(f.calls.find(c => /graph\.facebook/.test(c.url)).body.data[0].custom_data.value, want, 'amt ' + amt);
  }
});

test('Meta rejects: meta failed + error text in the response and in PostHog; still 200 and tagged', async () => {
  const f = metaMock(400);
  const body = ev({ id: 'pay_b', user: { email: 'z@c.co' }, product: { id: 'prod_vip' }, final_amount: 47 });
  const r = await handle({ httpMethod: 'POST', body, headers: sign(body) }, META);
  const j = JSON.parse(r.body);
  assert.equal(r.statusCode, 200); assert.equal(j.tag, 'pns2027-vip'); assert.equal(j.meta, 'failed');
  assert.match(j.meta_error, /400/);
  assert.match(f.calls.find(c => /posthog/.test(c.url)).body.properties.meta_error, /400/);
});

test('membership.went_valid with an amount of 0 and no receipt field still tags, Meta skipped', async () => {
  const f = metaMock();
  const body = ev({ user: { email: 'z@c.co' }, plan: { id: 'prod_vip' }, final_amount: 0 }, 'membership.went_valid');
  const r = await handle({ httpMethod: 'POST', body, headers: sign(body) }, META);
  assert.equal(JSON.parse(r.body).tag, 'pns2027-vip'); assert.equal(JSON.parse(r.body).meta, 'skipped');
});


// Per-person attribution (PM/Viktor, Dec 29): buyer fields on the contact, the person's ad on the PostHog purchase event,
// unmatched buyers tagged, extra tiers by WHOP_PRODUCT_TAGS.
function fullMock({ tags = ['pns2027-registered'], contactFields = [], metaStatus = 200 } = {}) {
  const f = mockFetch([
    [['POST', /\/contacts\/upsert/], () => ({ json: { contact: { id: 'c1', tags } } })],
    [['POST', /\/contacts\/c1\/tags/], () => ({ json: {} })],
    [['GET', /\/locations\/[^/]+\/customFields/], () => ({ json: { customFields: [
      { id: 'f_buy_product', fieldKey: 'contact.pns_buy_product' }, { id: 'f_buy_amount', fieldKey: 'contact.pns_buy_amount' },
      { id: 'f_buy_at', fieldKey: 'contact.pns_buy_at' }, { id: 'f_buy_pay', fieldKey: 'contact.pns_buy_payment_id' }, { id: 'f_vip_at', fieldKey: 'contact.pns_vip_paid_at' },
      { id: 'f_vip_amount', fieldKey: 'contact.pns_vip_amount' }, { id: 'f_vip_pay', fieldKey: 'contact.pns_vip_payment_id' },
      { id: 'f_utm_campaign', fieldKey: 'contact.pns_utm_campaign' }, { id: 'f_ad_id', fieldKey: 'contact.pns_ad_id' }, { id: 'f_first_ad_id', fieldKey: 'contact.pns_first_ad_id' },
      { id: 'f_first_campaign', fieldKey: 'contact.pns_first_utm_campaign' } ] } })],
    [['GET', /\/contacts\/c1$/], () => ({ json: { contact: { id: 'c1', tags, customFields: contactFields } } })],
    [['PUT', /\/contacts\/c1$/], () => ({ json: { succeded: true } })],
    [['POST', /graph\.facebook\.com/], () => (metaStatus === 200 ? { json: { events_received: 1 } } : { status: metaStatus, json: {} })],
    [['POST', /posthog\.com/], () => ({ json: { status: 1 } })],
  ]); global.fetch = f; return f;
}

test('VIP buy: buyer fields written, person\'s first + latest ad read from GHL onto the PostHog event, matched buyer not flagged', async () => {
  const f = fullMock({ contactFields: [{ id: 'f_utm_campaign', value: 'pns27_tomi_test_us' }, { id: 'f_ad_id', value: '1200999' }, { id: 'f_first_ad_id', value: '1200111' }, { id: 'f_first_campaign', value: 'pns27_stella_us' }] });
  const body = ev({ id: 'pay_t1', user: { email: 'b@c.co' }, product: { id: 'prod_vip' }, final_amount: 47 });
  const r = await handle({ httpMethod: 'POST', body, headers: sign(body) }, META);
  const j = JSON.parse(r.body);
  assert.equal(j.tag, 'pns2027-vip'); assert.equal(j.unmatched, undefined); assert.equal(j.meta, 'ok');
  const put = f.calls.find(c => c.method === 'PUT' && /\/contacts\/c1$/.test(c.url)).body.customFields;
  const val = id => (put.find(x => x.id === id) || {}).field_value;
  assert.equal(val('f_buy_product'), 'vip'); assert.equal(val('f_buy_amount'), '47'); assert.equal(val('f_buy_pay'), 'pay_t1'); assert.ok(val('f_vip_at') && val('f_buy_at'));
  assert.equal(val('f_vip_amount'), '47'); assert.equal(val('f_vip_pay'), 'pay_t1');
  const ph = f.calls.find(c => /posthog/.test(c.url)).body;
  assert.equal(ph.event, 'vip_purchased');
  assert.equal(ph.properties.utm_campaign, 'pns27_tomi_test_us'); assert.equal(ph.properties.ad_id, '1200999');
  assert.equal(ph.properties.first_ad_id, '1200111'); assert.equal(ph.properties.first_utm_campaign, 'pns27_stella_us');
  assert.equal(ph.properties.unmatched, false); assert.equal(ph.properties.product, 'vip');
  assert.equal(ph.properties.ghl_contact_id, 'c1'); assert.equal(ph.properties.payment_id, 'pay_t1'); assert.equal(ph.properties.value, 47);
  assert.deepEqual(f.calls.find(c => /\/tags/.test(c.url)).body, { tags: ['pns2027-vip'] });
});

test('buyer with no registration: tagged pns2027-buyer-unmatched as well, never dropped', async () => {
  const f = fullMock({ tags: [] });
  const body = ev({ id: 'pay_u', user: { email: 'nobody@c.co' }, product: { id: 'prod_vip' }, final_amount: 47 });
  const r = await handle({ httpMethod: 'POST', body, headers: sign(body) }, META);
  assert.equal(JSON.parse(r.body).unmatched, true);
  // The tag is created by GHL on first use: POST /contacts/{id}/tags with the names, no tag id, no pre-registration.
  const t = f.calls.find(c => /\/tags/.test(c.url));
  assert.equal(t.method, 'POST'); assert.match(t.url, /\/contacts\/c1\/tags$/);
  assert.deepEqual(t.body, { tags: ['pns2027-vip', 'pns2027-buyer-unmatched'] });
  assert.equal(f.calls.find(c => /posthog/.test(c.url)).body.properties.unmatched, true);
});

test('extra tiers via WHOP_PRODUCT_TAGS: tag, product name, Meta content, PostHog tier_purchased, real amount', async () => {
  const f = fullMock();
  const envT = { ...META, WHOP_PRODUCT_TAGS: 'prod_train:pns2027-training-buyer, prod_ft:pns2027-ft-buyer' };
  const body = ev({ id: 'pay_tr', user: { email: 'b@c.co' }, product: { id: 'prod_train' }, final_amount: 4000 });
  const r = await handle({ httpMethod: 'POST', body, headers: sign(body) }, envT);
  const j = JSON.parse(r.body);
  assert.equal(j.tag, 'pns2027-training-buyer'); assert.equal(j.value, 4000);
  const m = f.calls.find(c => /graph\.facebook/.test(c.url)).body.data[0];
  assert.equal(m.custom_data.value, 4000); assert.equal(m.custom_data.content_name, 'pns2027_training'); assert.equal(m.event_id, 'training_pay_tr');
  const ph = f.calls.find(c => /posthog/.test(c.url)).body;
  assert.equal(ph.event, 'tier_purchased'); assert.equal(ph.properties.product, 'training');
  assert.equal(f.calls.find(c => c.method === 'PUT').body.customFields.find(x => x.id === 'f_buy_product').field_value, 'training');
});

test('field/ad lookup failing never blocks the tag or the 200', async () => {
  const f = fullMock(); const routes = f; // override the contact GET with a 500
  global.fetch = mockFetch([
    [['POST', /\/contacts\/upsert/], () => ({ json: { contact: { id: 'c1', tags: ['pns2027-registered'] } } })],
    [['POST', /\/contacts\/c1\/tags/], () => ({ json: {} })],
    [['GET', /\/locations\/[^/]+\/customFields/], () => ({ status: 500, json: {} })],
    [['POST', /graph\.facebook\.com/], () => ({ json: { events_received: 1 } })],
    [['POST', /posthog\.com/], () => ({ json: { status: 1 } })],
  ]);
  const body = ev({ id: 'pay_x', user: { email: 'b@c.co' }, product: { id: 'prod_vip' }, final_amount: 47 });
  const r = await handle({ httpMethod: 'POST', body, headers: sign(body) }, META);
  assert.equal(r.statusCode, 200); assert.equal(JSON.parse(r.body).tag, 'pns2027-vip'); assert.equal(JSON.parse(r.body).meta, 'ok');
});
