const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const S = require('../site/funnel/score-core.js');
const D = require('../site/funnel/score-content.js');

const CODES = D.questions.map(q => q.code);
const all = v => Object.fromEntries(CODES.map(c => [c, v]));
const set = (base, over) => Object.assign(base, over);
const AREA_CODES = ['faith', 'supplies', 'mind', 'food', 'money', 'safety', 'income', 'utilities', 'family', 'community'];
// Answers for one area (by area code) set to three values.
const area = (base, code, vals) => { D.questions.filter(q => q.area === code).forEach((q, k) => { base[q.code] = vals[k]; }); return base; };

test('content: 30 questions, 10 areas x 3 in her order, her 5 answers 0-4', () => {
  assert.equal(D.version, 'rs_v2_stella30');
  assert.deepEqual(CODES, Array.from({ length: 30 }, (_, k) => 'q' + (k + 1)));
  assert.deepEqual(D.areas.map(a => a.code), AREA_CODES);
  D.areas.forEach((a, k) => assert.deepEqual(D.questions.filter(q => q.area === a.code).map(q => q.code), ['q' + (3 * k + 1), 'q' + (3 * k + 2), 'q' + (3 * k + 3)]));
  assert.deepEqual(D.scale, [
    { v: 0, label: 'Not prepared at all' }, { v: 1, label: 'Just getting started' }, { v: 2, label: 'Somewhat prepared' },
    { v: 3, label: 'Mostly prepared' }, { v: 4, label: 'Well prepared' },
  ]);
  assert.equal(S.maxValue(D), 4);
  assert.deepEqual(D.areas.map(a => a.name), [
    'Faith & Spiritual Preparedness', 'First Aid & Household Supplies', 'Mental & Emotional Preparedness',
    'Land, Food & Agriculture Preparedness', 'Financial Preparedness', 'Safety & Security Preparedness',
    'Income, Business & Future Readiness', 'Energy, Water & Utilities Preparedness', 'Family & Household Preparedness', 'Community Preparedness',
  ]);
});

test('content: area 2 is the spec replacement (SPEC_v2 part 2), word for word', () => {
  assert.deepEqual(D.questions.slice(3, 6).map(q => q.text), [
    'Does your household have first-aid supplies and the everyday necessities you rely on readily available?',
    'Do you have a plan for what you would do if the stores, pharmacy or services you normally rely on were closed for a while?',
    'Do you know basic first aid well enough to handle minor injuries until help arrives?',
  ]);
});

// Her source, when this checkout sits next to ook_agents (skipped otherwise): every question except q4-q6 (the spec's
// replacement) and q7 (one word, see the header of score-content.js) is hers, character for character.
const SOURCE = path.join(__dirname, '..', '..', 'ook_agents', 'pns', 'work', 'funnel', 'readiness', 'stella_form_source.md');
test('content: her questions word for word (from stella_form_source.md)', { skip: !fs.existsSync(SOURCE) && 'source not next to this checkout' }, () => {
  const src = fs.readFileSync(SOURCE, 'utf8');
  const hers = [];
  src.split('\n').forEach(l => { const m = l.match(/^(\d{1,2})\. (Do|Does|Have|Could|Are) (.*)$/); if (m) hers[Number(m[1]) - 1] = m[2] + ' ' + m[3]; });
  assert.equal(hers.length, 30);
  D.questions.forEach((q, k) => {
    if (k >= 3 && k <= 5) return;
    if (k === 6) { assert.equal(q.text, hers[6].replace('healthy strategies', 'good strategies')); return; }
    assert.equal(q.text, hers[k], q.code);
  });
  for (const b of D.bands) assert.ok(src.includes(b.message), b.code);
  assert.ok(src.includes(D.result.introGaps.replace('{count}', '${gapCount}').replace('{items}', "${gapCount === 1 ? 'item' : 'items'}").replace('{areas}', '${gapAreas}').replace('{total}', '${focusGroups.length}')));
  assert.ok(src.includes(D.result.introNone));
  assert.ok(src.includes(D.result.clear));
});

test('content: no restricted words anywhere in the page words or the page itself (first aid allowed)', () => {
  const RE = /medical|medicine|health|prescription|medication|doctor|cure|immune|vaccin|covid|ivermectin|supplement|detox/i;
  const files = ['site/score.html', 'site/funnel/score-content.js', 'site/funnel/score-core.js'];
  for (const f of files) assert.ok(!RE.test(fs.readFileSync(path.join(__dirname, '..', f), 'utf8')), f);
  assert.ok(!RE.test(JSON.stringify(D)));
  assert.ok(!/\$|\b997\b|\bprice\b|\boffer\b|\bpack\b/i.test(JSON.stringify([D.intro, D.result, D.bands, D.gate, D.areas])), 'no price or offer');
});

test('content: her bands + messages verbatim, night map per spec, result lines', () => {
  assert.deepEqual(D.bands.map(b => [b.code, b.name, b.max]), [
    ['getting_started', 'Getting Started', 39], ['building', 'Building Your Foundation', 59], ['growing', 'Growing Stronger', 79], ['well_prepared', 'Well Prepared', 100],
  ]);
  assert.equal(D.bands[0].message, "You're just getting started on your preparedness journey. Focus on building the basics in each area, one step at a time.");
  assert.deepEqual(Object.fromEntries(D.areas.map(a => [a.code, a.night])), {
    faith: 1, mind: 1, safety: 2, family: 2, community: 2, utilities: 3, food: 4, money: 4, income: 4, supplies: 4,
  });
  assert.equal(D.result.plan, "In four nights, you'll get a plan for every priority item above.");
  assert.equal(D.result.lowest.join('{area}').replace('{area}', 'X').replace('{area}', '2'), 'Your lowest area is X. Night 2 covers it.');
  // "See you Tuesday, Jan 19 at 6 PM Central" must match Night 1 in the event facts
  const ev = require('../netlify/functions/lib/event.js');
  const n1 = new Date(ev.sessions[0]);
  const day = n1.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric', timeZone: 'America/Chicago' });
  assert.equal(D.result.seeYou, 'See you ' + day + ' at 6 PM Central');
});

test('content: "About your household" = SPEC_v2 part 3 (8 questions, words, limits)', () => {
  const H = D.household;
  assert.equal(H.title, 'About your household');
  assert.deepEqual(H.questions.map(q => q.field), ['home', 'people', 'depends', 'worry', 'held_back', 'budget', 'ready', 'trained']);
  assert.deepEqual(H.questions.map(q => q.text), [
    'Where do you live?', 'How many people are you getting ready for?', 'Does anyone depend on you?', 'What worries you most about 2027?',
    'What has held you back so far?', 'If you had a clear plan, how much could you set aside to get your home ready over the next 3 months?',
    'How ready are you to start?', "Have you joined one of Dr. Stella's trainings before?",
  ]);
  const labels = f => H.questions.find(q => q.field === f).options.map(o => o.label);
  assert.deepEqual(labels('home'), ['A house', 'An apartment or condo', 'A farm or rural property', 'Other']);
  assert.deepEqual(labels('people'), ['Just me', '2', '3-4', '5 or more']);
  assert.deepEqual(labels('depends'), ['Children', 'Older parents', 'Pets', 'Someone with special needs', 'No one']);
  assert.deepEqual(labels('worry'), ['The power going out for days', 'The economy or my job', 'Food prices and empty shelves', 'Storms and disasters', 'War', 'A cyber attack', 'Having to leave home fast']);
  assert.deepEqual(labels('held_back'), ["Don't know where to start", 'Cost', 'Time', "My family isn't on board", 'It feels overwhelming', "I've started and need next steps"]);
  assert.deepEqual(labels('budget'), ['Under $250', '$250-$1,000', '$1,000-$3,000', '$3,000+', 'Prefer not to say']);
  assert.deepEqual(labels('ready'), ["I'm ready to start now", 'In the next few weeks', "I'm just looking"]);
  assert.deepEqual(labels('trained'), ['Yes', 'No']);
  const q = f => H.questions.find(x => x.field === f);
  assert.ok(q('depends').multi && !q('depends').max && q('depends').options.find(o => o.code === 'none').exclusive);
  assert.ok(q('worry').multi && q('worry').max === 2);
  assert.ok(q('trained').optional);
  assert.equal(H.questions.filter(x => x.optional).length, 1, 'only Q8 is optional');
  assert.equal(H.questions.filter(x => x.multi).length, 2);
});

test('math: her total, pct = round(score/120*100), area % = round(sum/12*100), red below 50', () => {
  let r = S.compute(all(0), D);
  assert.equal(r.score, 0); assert.equal(r.pct, 0); assert.equal(r.band, 'getting_started');
  r = S.compute(all(4), D);
  assert.equal(r.score, 120); assert.equal(r.pct, 100); assert.equal(r.band, 'well_prepared'); assert.equal(r.priorityCount, 0);
  r = S.compute(all(2), D);
  assert.equal(r.pct, 50); assert.equal(r.band, 'building');
  assert.ok(r.areas.every(a => a.pct === 50 && !a.low), '50% is not red');
  r = S.compute(area(all(4), 'faith', [1, 2, 2]), D); // faith 5/12 = 41.67 -> 42, red
  assert.equal(r.areas[0].pct, 42); assert.equal(r.areas[0].low, true);
  assert.equal(r.score, 113); assert.equal(r.pct, 94);
  r = S.compute(area(all(4), 'faith', [2, 2, 1]), D);
  assert.equal(r.areas[0].pct, 42);
  r = S.compute(area(all(4), 'faith', [2, 2, 2]), D);
  assert.equal(r.areas[0].pct, 50); assert.equal(r.areas[0].low, false);
  r = S.compute(area(all(4), 'faith', [4, 1, 0]), D);
  assert.equal(r.areas[0].pct, 42);
  // every area % is one of the 13 possible values
  for (let s = 0; s <= 12; s++) assert.ok([0, 8, 17, 25, 33, 42, 50, 58, 67, 75, 83, 92, 100].includes(Math.round(s / 12 * 100)));
});

test('bands: her edges 39 / 40, 59 / 60, 79 / 80 (pct <= max)', () => {
  for (const [p, b] of [[0, 'getting_started'], [39, 'getting_started'], [40, 'building'], [59, 'building'], [60, 'growing'], [79, 'growing'], [80, 'well_prepared'], [100, 'well_prepared']]) {
    assert.equal(S.bandFor(p, D), b, String(p));
  }
  const withSum = sum => { const a = all(0); let left = sum; for (const c of CODES) { const v = Math.min(4, left); a[c] = v; left -= v; } return a; };
  // 47/120 = 39.17 -> 39; 48/120 = 40; 71 -> 59.17 -> 59; 72 -> 60; 95 -> 79.17 -> 79; 96 -> 80
  for (const [sum, pct, band] of [[47, 39, 'getting_started'], [48, 40, 'building'], [71, 59, 'building'], [72, 60, 'growing'], [95, 79, 'growing'], [96, 80, 'well_prepared']]) {
    const r = S.compute(withSum(sum), D);
    assert.equal(r.pct, pct, String(sum)); assert.equal(r.band, band, String(sum));
  }
});

test('priority items: answers 0 or 1; her card order (gaps first, then lowest %, then most gaps)', () => {
  const a = all(3);
  area(a, 'faith', [2, 2, 2]);       // 50%, no gaps
  area(a, 'money', [1, 4, 4]);       // 75%, 1 gap
  area(a, 'utilities', [0, 3, 3]);   // 50%, 1 gap
  area(a, 'family', [1, 1, 4]);      // 50%, 2 gaps
  area(a, 'income', [0, 0, 0]);      // 0%, 3 gaps
  const r = S.compute(a, D);
  assert.equal(r.priorityCount, 1 + 1 + 2 + 3);
  assert.equal(r.gapAreas, 4);
  assert.deepEqual(r.sorted.slice(0, 4).map(x => x.code), ['income', 'family', 'utilities', 'money'], 'family before utilities: same %, more gaps');
  assert.equal(r.sorted[4].code, 'faith', 'no-gap areas after, lowest % first');
  assert.deepEqual(r.sorted.slice(5).map(x => x.code), ['supplies', 'mind', 'food', 'safety', 'community'], 'ties keep her order');
  assert.deepEqual(r.areas.find(x => x.code === 'family').gaps, ['q25', 'q26']);
  assert.deepEqual(r.areas.find(x => x.code === 'income').gaps, ['q19', 'q20', 'q21']);
  assert.equal(r.lowest, 'income'); assert.equal(r.night, 4);
});

test('lowest area: lowest %; tie -> more gaps, then her order; night map', () => {
  assert.equal(S.compute(all(2), D).lowest, 'faith', 'all equal -> first area');
  assert.equal(S.compute(all(2), D).night, 1);
  // an area with no gaps can be lower than one with a gap: lowest is by %, not her card order
  let r = S.compute(area(area(all(4), 'safety', [2, 2, 2]), 'community', [1, 4, 4]), D);
  assert.equal(r.lowest, 'safety'); assert.equal(r.night, 2);
  assert.equal(r.sorted[0].code, 'community', 'but her cards put the area with a gap first');
  // tie at 50%: utilities (1 gap) beats family (0 gaps) even though family is later... and earlier areas with 0 gaps
  r = S.compute(area(area(all(4), 'faith', [2, 2, 2]), 'utilities', [0, 3, 3]), D);
  assert.equal(r.lowest, 'utilities'); assert.equal(r.night, 3);
  for (const [code, night] of [['supplies', 4], ['mind', 1], ['food', 4], ['money', 4], ['income', 4], ['family', 2], ['community', 2]]) {
    assert.equal(S.compute(area(all(4), code, [0, 0, 0]), D).night, night, code);
  }
});

test('answer string: 30 digits in her order; parse is strict', () => {
  const a = set(all(4), { q1: 0, q2: 1, q30: 3 });
  const s = S.answerString(a, D);
  assert.equal(s, '0,1,' + Array(27).fill('4').join(',') + ',3');
  assert.deepEqual(S.parseAnswers(s, D), a);
  assert.equal(S.parseAnswers(s + ',4', D), null, '31 answers');
  assert.equal(S.parseAnswers(s.replace(/,3$/, ''), D), null, '29 answers');
  assert.equal(S.parseAnswers(s.replace(/,3$/, ',5'), D), null, 'out of range');
  assert.equal(S.parseAnswers(s.replace(/,3$/, ',x'), D), null);
  assert.equal(S.parseAnswers(s.replace(/,3$/, ', 3'), D), null);
  assert.equal(S.parseAnswers('', D), null);
});

test('household validation: allow-lists, required, "No one" exclusive, worry up to 2, Q8 optional', () => {
  const ok = { home: 'house', people: '3_4', depends: 'children,pets', worry: 'power,war', held_back: 'cost', budget: '250_1000', ready: 'now', trained: '' };
  assert.deepEqual(S.cleanHousehold(ok, D), ok);
  assert.deepEqual(S.cleanHousehold(Object.assign({}, ok, { depends: ['pets', 'children', 'pets'], trained: 'yes' }), D), Object.assign({}, ok, { trained: 'yes' }), 'arrays, dedupe, option order');
  assert.deepEqual(S.cleanHousehold(Object.assign({}, ok, { trained: undefined }), D).trained, '', 'Q8 may be missing');
  assert.equal(S.cleanHousehold(Object.assign({}, ok, { home: 'castle' }), D), null);
  assert.equal(S.cleanHousehold(Object.assign({}, ok, { home: '' }), D), null, 'required');
  assert.equal(S.cleanHousehold(Object.assign({}, ok, { ready: undefined }), D), null, 'required');
  assert.equal(S.cleanHousehold(Object.assign({}, ok, { home: 'house,apt' }), D), null, 'single answer');
  assert.equal(S.cleanHousehold(Object.assign({}, ok, { worry: 'power,war,cyber' }), D), null, 'up to 2');
  assert.deepEqual(S.cleanHousehold(Object.assign({}, ok, { worry: 'cyber' }), D).worry, 'cyber', 'one is fine');
  assert.equal(S.cleanHousehold(Object.assign({}, ok, { depends: 'none,pets' }), D), null, '"No one" is exclusive');
  assert.deepEqual(S.cleanHousehold(Object.assign({}, ok, { depends: 'children,parents,pets,special' }), D).depends, 'children,parents,pets,special', 'pick all');
  assert.equal(S.cleanHousehold(Object.assign({}, ok, { trained: 'maybe' }), D), null);
  assert.equal(S.cleanHousehold(null, D), null);
});

test('display order (asked) differs from data order; the data stays in her order', () => {
  // PM, Dec 21: practical areas first, Faith near the end. Display only.
  assert.deepEqual(D.displayOrder, ['supplies', 'utilities', 'food', 'safety', 'family', 'money', 'income', 'mind', 'faith', 'community']);
  assert.deepEqual([...D.displayOrder].sort(), [...AREA_CODES].sort(), 'every area once');
  assert.deepEqual(D.areas.map(a => a.code), AREA_CODES, 'data order unchanged');
  const shown = S.displayQuestions(D).map(q => q.code);
  assert.deepEqual(shown, ['q4', 'q5', 'q6', 'q22', 'q23', 'q24', 'q10', 'q11', 'q12', 'q16', 'q17', 'q18', 'q25', 'q26', 'q27',
    'q13', 'q14', 'q15', 'q19', 'q20', 'q21', 'q7', 'q8', 'q9', 'q1', 'q2', 'q3', 'q28', 'q29', 'q30']);
  assert.notDeepEqual(shown, CODES);
  assert.deepEqual([...shown].sort(), [...CODES].sort(), 'every question once');
  // She answers in the asked order: the k-th screen gets value k % 5. The data comes out in HER order.
  const a = {};
  shown.forEach((c, k) => { a[c] = k % 5; });
  const s = S.answerString(a, D);
  assert.equal(s.split(',').length, 30);
  CODES.forEach((c, k) => assert.equal(Number(s.split(',')[k]), shown.indexOf(c) % 5, c));
  assert.equal(s.split(',')[0], String(shown.indexOf('q1') % 5), 'position 1 = q1 (faith), though it was asked 25th');
  assert.deepEqual(S.parseAnswers(s, D), a, 'the server reads it back to the same answers');
  const r = S.compute(a, D);
  assert.equal(r.areas[0].code, 'faith', 'pns_rs_area_1 is faith');
  assert.equal(r.areas[1].code, 'supplies', 'pns_rs_area_2 is supplies');
  // her sorting rules on the result, not the display order: all-equal areas keep HER order
  assert.deepEqual(S.compute(all(2), D).sorted.map(x => x.code), AREA_CODES);
  for (const ar of D.areas) assert.ok(ar.short && ar.short.length <= 32, ar.code + ' short label');
});
