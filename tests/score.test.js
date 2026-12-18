const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const S = require('../site/funnel/score-core.js');
const D = require('../site/funnel/score-data.js');

const all = v => Object.fromEntries(D.questions.map(q => [q.code, v]));

test('data: 4 profile + 15 scored questions, 6 areas, her 5-point scale', () => {
  assert.equal(D.profile.length, 4);
  assert.equal(D.questions.length, 15);
  assert.deepEqual(D.areas.map(a => a.code), ['plan', 'water', 'power', 'food', 'money', 'people']);
  assert.deepEqual(D.scale.map(s => s.label), ['Not prepared at all', 'Just getting started', 'Somewhat prepared', 'Mostly prepared', 'Well prepared']);
  assert.deepEqual(D.bands.map(b => b.name), ['Just starting', 'Partway there', 'Well on your way']);
  for (const q of D.questions) {
    assert.ok(D.areas.some(a => a.code === q.area), q.code);
    assert.ok(q.todo && q.src, q.code);
  }
  assert.equal(new Set(D.questions.map(q => q.code)).size, 15);
});

test('data: no health or medical words, no numbers in the result wording', () => {
  const txt = fs.readFileSync(path.join(__dirname, '..', 'site', 'funnel', 'score-data.js'), 'utf8').replace(/^\s*\/\/.*$/gm, '');
  assert.ok(!/health|medical|medication|first aid|mental|emotional|illness|immune|cure|detox|supplement|covid|vaccin|ivermectin/i.test(txt));
  const resultWords = JSON.stringify([D.bands, D.result, D.areas.map(a => a.name)]);
  assert.ok(!/%|out of|\b\d+ ?\/ ?\d+\b|score of/i.test(resultWords));
});

test('bands: edges 0.39 / 0.40 / 0.74 / 0.75', () => {
  assert.equal(S.bandFor(0, D), 'just_starting');
  assert.equal(S.bandFor(0.39, D), 'just_starting');
  assert.equal(S.bandFor(0.40, D), 'partway');
  assert.equal(S.bandFor(0.74, D), 'partway');
  assert.equal(S.bandFor(0.75, D), 'well_on_way');
  assert.equal(S.bandFor(1, D), 'well_on_way');
});

test('bands from real answers: sum 23 -> just starting, 24 -> partway, 44 -> partway, 45 -> well on your way', () => {
  const withSum = sum => { // spread a total over the 15 answers (max 4 each)
    const a = all(0); let left = sum;
    for (const q of D.questions) { const v = Math.min(4, left); a[q.code] = v; left -= v; }
    return a;
  };
  assert.equal(S.compute(withSum(23), D).band, 'just_starting');
  assert.equal(S.compute(withSum(24), D).band, 'partway');
  assert.equal(S.compute(withSum(44), D).band, 'partway');
  assert.equal(S.compute(withSum(45), D).band, 'well_on_way');
  assert.equal(S.compute(all(0), D).band, 'just_starting');
  assert.equal(S.compute(all(4), D).band, 'well_on_way');
});

test('start here: lowest area; ties go plan, water, power, food, money, people', () => {
  assert.equal(S.compute(all(2), D).start, 'plan');
  const a = all(2); a.water1 = 0; a.water2 = 4; a.money1 = 0; a.money2 = 4; // every area averages 2 -> plan (first)
  assert.equal(S.compute(a, D).start, 'plan');
  const b = all(3); b.money1 = 1; b.money2 = 1; b.people1 = 1; b.people2 = 1; // money and people tie at 1
  assert.equal(S.compute(b, D).start, 'money');
  const c = all(3); c.power1 = 0; // power alone lowest
  assert.equal(S.compute(c, D).start, 'power');
});

test('groups: start / next (< 2.5, lowest first) / good (>= 2.5); areas string', () => {
  const a = all(4);
  a.water1 = 0; a.water2 = 0;            // water 0   -> start
  a.food1 = 2; a.food2 = 2; a.food3 = 2; // food 2    -> next
  a.money1 = 1; a.money2 = 2;            // money 1.5 -> next, before food
  a.people1 = 2; a.people2 = 3;          // people 2.5 -> good (edge)
  const r = S.compute(a, D);
  assert.equal(r.start, 'water');
  assert.deepEqual(r.next, ['money', 'food']);
  assert.deepEqual(r.good, ['plan', 'power', 'people']);
  assert.equal(r.areas, 'plan:good;water:start;power:good;food:next;money:next;people:good');
});

test('gaps: answers 0 or 1 in the start area, in question order', () => {
  const a = all(3);
  a.plan1 = 1; a.plan2 = 2; a.plan3 = 0; a.plan4 = 0; a.plan5 = 4;
  const r = S.compute(a, D);
  assert.equal(r.start, 'plan');
  assert.deepEqual(r.gaps, ['plan1', 'plan3', 'plan4']);
  assert.deepEqual(S.compute(all(2), D).gaps, [], 'no 0/1 answers -> no gaps');
});

test('answer string: profile then scored answers', () => {
  const s = S.answerString({ p1: 'house', p2: '3_4', p3: ['children', 'pets'], p4: '100_500' }, Object.assign(all(2), { plan1: 0 }), D);
  assert.ok(s.startsWith('p1=house;p2=3_4;p3=children,pets;p4=100_500;plan1=0;plan2=2;'));
  assert.ok(s.endsWith('people2=2'));
});
