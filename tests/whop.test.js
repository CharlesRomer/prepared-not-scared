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
