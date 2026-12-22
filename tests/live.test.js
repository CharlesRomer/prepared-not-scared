const test = require('node:test');
const assert = require('node:assert');

test('live switchboard: clean() keeps what is not sent, rejects bad input', async () => {
  const { clean } = await import('../netlify/functions/live-state.mjs');
  const a = clean({ video: 'dQw4w9WgXcQ' });
  assert.equal(a.video, 'dQw4w9WgXcQ'); assert.equal(a.buy.on, false); assert.equal(a.mode, 'auto'); assert.equal(a.chat, true);
  const b = clean({ buy: { on: true, url: 'https://whop.com/x', label: 'Get the Pack', at: '2027-01-19T19:42:00-06:00' }, note: 'Open now <b>' }, a);
  assert.equal(b.video, 'dQw4w9WgXcQ'); assert.equal(b.buy.on, true); assert.equal(b.buy.at, '2027-01-20T01:42:00.000Z');
  assert.equal(b.note, 'Open now b');
  const c = clean({ buy: { on: false } }, b);
  assert.equal(c.buy.on, false); assert.equal(c.buy.url, 'https://whop.com/x');
  const w = clean({ work: { on: true, url: 'https://preparednotscared.org/wb1', label: "Tonight's workbook" }, alert: 'Stream restarting', mode: 'on', chat: false }, c);
  assert.equal(w.work.on, true); assert.equal(w.buy.url, 'https://whop.com/x'); assert.equal(w.alert, 'Stream restarting'); assert.equal(w.mode, 'on'); assert.equal(w.chat, false);
  assert.equal(clean({ buy: { on: true, url: '' } }), null);
  assert.equal(clean({ work: { on: true } }), null);
  assert.equal(clean({ buy: { url: 'javascript:alert(1)' } }), null);
  assert.equal(clean({ buy: { url: 'http://x.com' } }), null);
  assert.equal(clean({ buy: { at: 'soon' } }), null);
  assert.equal(clean({ video: 'bad id!' }), null);
  assert.equal(clean({ mode: 'maybe' }), null);
});

test('live questions: cleanQuestion()', async () => {
  const { cleanQuestion } = await import('../netlify/functions/live-state.mjs');
  assert.deepEqual(cleanQuestion({ text: '  How much water per person?  ', name: 'Ann', email: 'A@x.com', night: '2' }),
    { text: 'How much water per person?', name: 'Ann', email: 'a@x.com', night: '2' });
  assert.equal(cleanQuestion({ text: 'hi' }), null);
  assert.equal(cleanQuestion({ text: 'Is this ok?', email: 'nope' }).email, '');
  assert.equal(cleanQuestion({ text: 'x'.repeat(900) }).text.length, 600);
});
