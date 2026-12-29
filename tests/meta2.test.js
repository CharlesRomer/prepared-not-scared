const test = require('node:test');
const assert = require('node:assert');
const meta = require('../netlify/functions/lib/meta');

function mock(status = 200, failFor = null) {
  const calls = [];
  global.fetch = async (url, opts) => {
    const dataset = url.match(/v21\.0\/(\w+)\/events/)[1];
    calls.push({ dataset, token: new URL(url).searchParams.get('access_token'), body: JSON.parse(opts.body) });
    const bad = failFor === dataset;
    return { ok: !bad, status: bad ? 400 : status, text: async () => bad ? '{"error":1}' : '{"events_received":1}' };
  };
  return calls;
}
const d = { email: 'a@x.com', meta_event_id: 'reg_abc', page_url: 'https://preparednotscared.org/' };

test('two datasets: both get the same event with the same event_id', async () => {
  const calls = mock();
  const env = { META_DATASET_ID: '111', META_CAPI_TOKEN: 't1', META_DATASET_ID_2: '222', META_CAPI_TOKEN_2: 't2' };
  assert.equal(await meta.sendCompleteRegistration(d, {}, env), 'ok');
  assert.deepEqual(calls.map(c => [c.dataset, c.token]).sort(), [['111', 't1'], ['222', 't2']]);
  assert.ok(calls.every(c => c.body.data[0].event_id === 'reg_abc' && c.body.data[0].event_name === 'CompleteRegistration'));
  const calls2 = mock();
  assert.equal(await meta.sendPurchase({ email: 'a@x.com', value: 47, eventId: 'vip_p1', contentName: 'pns2027_vip' }, env), 'ok');
  assert.deepEqual(calls2.map(c => c.dataset).sort(), ['111', '222']);
  assert.ok(calls2.every(c => c.body.data[0].event_id === 'vip_p1'));
});

test('second dataset off while blank; a half-set second dataset is ignored; one failure -> failed', async () => {
  let calls = mock();
  assert.equal(await meta.sendCompleteRegistration(d, {}, { META_DATASET_ID: '111', META_CAPI_TOKEN: 't1', META_DATASET_ID_2: '222' }), 'ok');
  assert.deepEqual(calls.map(c => c.dataset), ['111']);
  assert.equal(await meta.sendCompleteRegistration(d, {}, {}), 'skipped');
  calls = mock(200, '222');
  assert.equal(await meta.sendCompleteRegistration(d, {}, { META_DATASET_ID: '111', META_CAPI_TOKEN: 't1', META_DATASET_ID_2: '222', META_CAPI_TOKEN_2: 't2' }), 'failed');
  assert.equal(calls.length, 2);
});


test('per-dataset status after a send: ok for the sent one, "no token" for a dataset still waiting for its token', async () => {
  global.fetch = async () => ({ ok: true, status: 200, text: async () => '{"events_received":1}' });
  const d = { email: 'a@b.co', meta_event_id: 'ev1', page_url: 'https://preparednotscared.org/' };
  assert.equal(await meta.sendCompleteRegistration(d, {}, { META_DATASET_ID: '111', META_CAPI_TOKEN: 't1', META_DATASET_ID_2: '222' }), 'ok');
  assert.deepEqual(meta.lastResults, { 111: 'ok', 222: 'no token' });
  assert.deepEqual(meta.datasetStatus({ META_DATASET_ID: '111', META_CAPI_TOKEN: 't1', META_DATASET_ID_2: '222', META_CAPI_TOKEN_2: 't2' }), { 111: 'ready', 222: 'ready' });
});
