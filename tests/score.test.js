const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const S = require('../site/funnel/score-core.js');
const D = require('../site/funnel/score-content.js');

const IDS = ['w1a', 'w1b', 'w2a', 'w2b', 'w2c', 'w3a', 'w3b', 'w4a', 'w4b', 'w6a', 'w7a', 'w8a', 'w8b', 'w9a', 'w10a', 'w11a', 'w12a'];
const all = v => Object.fromEntries(D.questions.map(q => [q.code, v]));
const set = (base, over) => Object.assign(base, over);

test('content: the Pack set (17 statements, Pack IDs, Pack scale), 5 profile questions, 4 areas', () => {
  assert.equal(D.version, 'rs_v1_pack20');
  assert.deepEqual(D.questions.map(q => q.code), IDS);
  assert.ok(D.questions.every(q => q.code.startsWith('w' + q.week)), 'ID = Pack week + letter');
  assert.ok(D.questions.every(q => q.week !== 5), 'no week-5 statements');
  assert.ok(D.questions.every(q => !q.draft), 'Pack wording is not ours, so never marked as draft');
  assert.deepEqual(D.scale, [{ v: 0, label: 'Not yet' }, { v: 1, label: 'Partly' }, { v: 2, label: 'Yes' }]);
  assert.equal(S.maxValue(D), 2);
  assert.deepEqual(D.areas.map(a => [a.code, a.name, a.night]),
    [['plan', 'Your first 72 hours', 2], ['water', 'Water', 3], ['power', 'Power and the house', 3], ['food', 'Food', 4]]);
  const by = a => D.questions.filter(q => q.area === a).map(q => q.code);
  assert.deepEqual(by('plan'), ['w1a', 'w1b', 'w2c', 'w11a', 'w12a']);
  assert.deepEqual(by('water'), ['w2a', 'w3a', 'w3b']);
  assert.deepEqual(by('food'), ['w2b', 'w4a', 'w4b', 'w7a']);
  assert.deepEqual(by('power'), ['w6a', 'w8a', 'w8b', 'w9a', 'w10a']);
  assert.deepEqual(D.profile.map(p => p.field), ['home_type', 'adults', 'children', 'household_ticks', 'prep_budget']);
  assert.deepEqual(D.profile[3].options.map(o => o.label), ['Baby', 'Someone over 70', 'A pet', 'All-electric home', 'None of these']);
  assert.ok(D.profile[3].multi && D.profile[3].options[4].exclusive);
  assert.deepEqual(D.bands.map(b => b.name), ['Just starting', 'Partway there', 'Well on your way']);
});

test('content: draft header, no health or medical words, no numbers in the result wording', () => {
  const raw = fs.readFileSync(path.join(__dirname, '..', 'site', 'funnel', 'score-content.js'), 'utf8');
  assert.ok(raw.startsWith('// DRAFT, not approved by Charles or checked by Dr. Stella. Statements copied word for word from\n// pns/work/offer/pack_tool_spec_DRAFT.md part 6; do not reword (the Pack score carries over).'));
  const txt = raw.replace(/^\s*\/\/.*$/gm, '');
  assert.ok(!/health|medical|medication|first aid|cpr|device|mental|emotional|illness|immune|cure|detox|supplement|covid|vaccin|ivermectin/i.test(txt));
  const resultWords = JSON.stringify([D.bands, D.result, D.areas.map(a => a.name)]);
  assert.ok(!/%|out of|\b\d+ ?\/ ?\d+\b|score of/i.test(resultWords));
});

test('bands: share edges 0.39 / 0.40 / 0.74 / 0.75', () => {
  assert.equal(S.bandFor(0, D), 'just_starting');
  assert.equal(S.bandFor(0.39, D), 'just_starting');
  assert.equal(S.bandFor(0.40, D), 'partway');
  assert.equal(S.bandFor(0.74, D), 'partway');
  assert.equal(S.bandFor(0.75, D), 'well_on_way');
  assert.equal(S.bandFor(1, D), 'well_on_way');
});

test('bands from real answers (share = sum / 34): 13 -> just starting, 14 -> partway, 25 -> partway, 26 -> well on your way', () => {
  const withSum = sum => { // spread a total over the 17 answers (max 2 each)
    const a = all(0); let left = sum;
    for (const q of D.questions) { const v = Math.min(2, left); a[q.code] = v; left -= v; }
    return a;
  };
  assert.equal(S.compute(withSum(13), D).band, 'just_starting'); // 0.382
  assert.equal(S.compute(withSum(14), D).band, 'partway');       // 0.412
  assert.equal(S.compute(withSum(25), D).band, 'partway');       // 0.735
  assert.equal(S.compute(withSum(26), D).band, 'well_on_way');   // 0.765
  assert.equal(S.compute(all(0), D).band, 'just_starting');
  assert.equal(S.compute(all(1), D).band, 'partway');            // all "Partly" = 0.5
  assert.equal(S.compute(all(2), D).band, 'well_on_way');
});

test('start here: lowest area mean; ties go plan, water, power, food', () => {
  assert.equal(S.compute(all(1), D).start, 'plan', 'all tied -> plan');
  assert.equal(S.compute(set(all(2), { w2a: 0, w3a: 0, w3b: 0, w2b: 0, w4a: 0, w4b: 0, w7a: 0 }), D).start, 'water', 'water and food tie at 0 -> water');
  assert.equal(S.compute(set(all(2), { w2b: 0, w4a: 0, w4b: 0, w7a: 0, w6a: 0, w8a: 0, w8b: 0, w9a: 0, w10a: 0 }), D).start, 'power', 'power and food tie at 0 -> power');
  assert.equal(S.compute(set(all(2), { w7a: 1 }), D).start, 'food', 'food alone lowest');
});

test('groups: start / next (mean < 1.25, lowest first) / good (mean >= 1.25); areas string', () => {
  const a = set(all(2), {
    w2a: 0, w3a: 0, w3b: 0,                   // water 0    -> start
    w6a: 1, w8a: 1, w8b: 1, w9a: 1, w10a: 2,  // power 1.2  -> next
    w4a: 1, w4b: 1, w7a: 1,                   // food 1.25  -> good (edge)
  });
  const r = S.compute(a, D);
  assert.equal(r.start, 'water');
  assert.deepEqual(r.next, ['power']);
  assert.deepEqual(r.good, ['plan', 'food']);
  assert.equal(r.areas, 'plan:good;water:start;power:next;food:good');
  const b = S.compute(set(all(1), { w2a: 0, w3a: 0, w3b: 0, w6a: 0, w2b: 2, w4a: 2, w4b: 2, w7a: 2 }), D);
  assert.equal(b.start, 'water');
  assert.deepEqual(b.next, ['power', 'plan'], 'power 0.8 before plan 1');
  assert.deepEqual(b.good, ['food']);
});

test('to-dos: start-area statements answered "Not yet" or "Partly", in statement order', () => {
  const r = S.compute(set(all(2), { w1a: 1, w2c: 0, w11a: 0 }), D);
  assert.equal(r.start, 'plan');
  assert.deepEqual(r.gaps, ['w1a', 'w2c', 'w11a']);
  assert.deepEqual(S.compute(all(2), D).gaps, [], 'all "Yes" -> no to-dos');
});

test('answer string: statements only, keyed by Pack ID, in Pack order', () => {
  const s = S.answerString(set(all(2), { w1b: 0, w12a: 1 }), D);
  assert.equal(s, 'w1a=2;w1b=0;w2a=2;w2b=2;w2c=2;w3a=2;w3b=2;w4a=2;w4b=2;w6a=2;w7a=2;w8a=2;w8b=2;w9a=2;w10a=2;w11a=2;w12a=1');
});
