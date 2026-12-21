const test = require('node:test');
const assert = require('node:assert');

test('live switchboard: clean() keeps what is not sent, rejects bad input', async () => {
  const { clean } = await import('../netlify/functions/live-state.mjs');
  const a = clean({ video: 'dQw4w9WgXcQ' });
  assert.equal(a.video, 'dQw4w9WgXcQ'); assert.equal(a.buy.on, false);
  const b = clean({ buy: { on: true, url: 'https://whop.com/x', label: 'Get the Pack' }, note: 'Open now <b>' }, a);
  assert.equal(b.video, 'dQw4w9WgXcQ'); assert.deepEqual(b.buy, { on: true, url: 'https://whop.com/x', label: 'Get the Pack' });
  assert.equal(b.note, 'Open now b');
  const c = clean({ buy: { on: false } }, b);
  assert.equal(c.buy.on, false); assert.equal(c.buy.url, 'https://whop.com/x');
  assert.equal(clean({ buy: { on: true, url: '' } }), null);           // a button that goes nowhere
  assert.equal(clean({ buy: { url: 'javascript:alert(1)' } }), null);  // https only
  assert.equal(clean({ buy: { url: 'http://x.com' } }), null);
  assert.equal(clean({ video: 'bad id!' }), null);
});
