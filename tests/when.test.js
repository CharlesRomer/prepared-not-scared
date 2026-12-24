// Event-week phases (site/funnel/when.js), driven by the same EVENT facts the register function uses.
const test = require('node:test');
const assert = require('node:assert');
const When = require('../site/funnel/when.js');
const EVENT = require('../netlify/functions/lib/event.js');
const at = s => Date.parse(s);

test('before Night 1: phase before, Night 1 next, no join tag', () => {
  const p = When.phase(EVENT, at('2027-01-10T12:00:00-06:00'));
  assert.deepStrictEqual([p.phase, p.next, p.missed, p.rel, p.liveNow], ['before', 0, 0, 'later', false]);
  assert.strictEqual(When.phase(EVENT, at('2027-01-19T17:59:00-06:00')).rel, 'tonight');
  assert.strictEqual(When.joinTag(EVENT, at('2027-01-19T17:59:00-06:00')), '');
});

test('during Night 1: week, live now, late-n1', () => {
  const p = When.phase(EVENT, at('2027-01-19T18:30:00-06:00'));
  assert.deepStrictEqual([p.phase, p.next, p.missed, p.rel, p.liveNow], ['week', 0, 0, 'live', true]);
  assert.strictEqual(When.joinTag(EVENT, at('2027-01-19T18:30:00-06:00')), 'pns2027-late-n1');
});

test('after Night 1 ends (7:30 PM): Night 2 is tomorrow, one missed, late-n2', () => {
  const p = When.phase(EVENT, at('2027-01-19T19:31:00-06:00'));
  assert.deepStrictEqual([p.phase, p.next, p.missed, p.rel], ['week', 1, 1, 'tomorrow']);
  assert.strictEqual(When.joinTag(EVENT, at('2027-01-19T19:31:00-06:00')), 'pns2027-late-n2');
});

test('Wednesday morning: Night 2 is tonight; Friday 5 PM: Night 4 tonight, three missed', () => {
  assert.strictEqual(When.phase(EVENT, at('2027-01-20T09:00:00-06:00')).rel, 'tonight');
  const p = When.phase(EVENT, at('2027-01-22T17:00:00-06:00'));
  assert.deepStrictEqual([p.next, p.missed, p.rel], [3, 3, 'tonight']);
  assert.strictEqual(When.joinTag(EVENT, at('2027-01-22T17:00:00-06:00')), 'pns2027-late-n4');
});

test('Night 4 over (7:30 PM Fri Jan 22): after, replays open until Jan 24 11:59 PM Central, then closed', () => {
  const p = When.phase(Object.assign({}, EVENT, { replayEndsAt: '2027-01-24T23:59:59-06:00' }), at('2027-01-22T19:31:00-06:00'));
  assert.deepStrictEqual([p.phase, p.next, p.missed, p.replayOpen], ['after', -1, 4, true]);
  assert.strictEqual(When.joinTag(EVENT, at('2027-01-22T19:31:00-06:00')), 'pns2027-after-live');
  const q = When.phase(Object.assign({}, EVENT, { replayEndsAt: '2027-01-24T23:59:59-06:00' }), at('2027-01-25T00:00:01-06:00'));
  assert.strictEqual(q.replayOpen, false);
});

test('Central calendar day is used for tonight/tomorrow (11 PM Central Tue is still Tuesday)', () => {
  assert.strictEqual(When.centralDay(at('2027-01-19T23:30:00-06:00')), '2027-01-19');
  assert.strictEqual(When.centralDay(at('2027-01-20T00:30:00-06:00')), '2027-01-20');
  // 7 PM Pacific on Tue = 9 PM Central: Night 2 is "tomorrow"
  assert.strictEqual(When.phase(EVENT, at('2027-01-19T19:00:00-08:00')).rel, 'tomorrow');
});

test('no sessions: safe defaults', () => {
  const p = When.phase({}, Date.now());
  assert.deepStrictEqual([p.phase, p.next, p.total], ['before', -1, 0]);
});
