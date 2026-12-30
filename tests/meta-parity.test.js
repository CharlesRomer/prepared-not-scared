// Meta parity with live main (PM/Charles, Dec 30): the home form must send Meta EXACTLY what main@209606d sends.
// Runs the same registration cases (new contact, repeat contact, GHL down) through main's register.js and this build's,
// with GHL and Meta stubbed (nothing leaves the process), and compares the server Meta call: fired?, event name,
// event id, action source, dataset. Also compares the browser side by reading funnel.js: pixel condition + payload.
// MAIN_DIR = a checkout of main (default /tmp/mainwt, `git worktree add /tmp/mainwt origin/main`); skipped if absent.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { mockFetch, ghlRoutes, reg, post } = require('./helpers');

const MAIN = process.env.MAIN_DIR || '/tmp/mainwt';
const HERE = path.join(__dirname, '..');
const hasMain = fs.existsSync(path.join(MAIN, 'netlify/functions/register.js'));
const ENV = { GHL_PIT_PNS: 'tok', META_DATASET_ID: '123', META_CAPI_TOKEN: 'sekret', META_DATASET_ID_2: '456', META_CAPI_TOKEN_2: 'sekret2' };
const ENV_KEYS = ['GHL_PIT', 'GHL_PIT_PNS', 'GHL_LOCATION_ID', 'SEND_CONFIRMATION_EMAIL', 'META_DATASET_ID', 'META_CAPI_TOKEN', 'META_DATASET_ID_2', 'META_CAPI_TOKEN_2', 'META_TEST_EVENT_CODE', 'CDR_SYNC_ENABLED', 'GHL_PIT_CDR', 'GHL_CDR_LOCATION_ID', 'DEPLOY_PRIME_URL'];

function load(dir) {
  ENV_KEYS.forEach(k => delete process.env[k]);
  Object.assign(process.env, ENV);
  for (const k of Object.keys(require.cache)) if (k.startsWith(path.join(dir, 'netlify/'))) delete require.cache[k];
  return require(path.join(dir, 'netlify/functions/register')).handler;
}
const quiet = () => { const e = console.error, l = console.log; console.error = () => {}; console.log = () => {}; return () => { console.error = e; console.log = l; }; };

// What Meta would receive, per dataset, reduced to the fields that matter for counting.
function metaCalls(f) {
  return f.calls.filter(c => /graph\.facebook\.com/.test(c.url)).map(c => ({
    dataset: c.url.replace(/.*facebook\.com\/v[\d.]+\/(\d+)\/events.*/, '$1'),
    test_event_code: c.body.test_event_code || null,
    events: (c.body.data || []).map(e => ({ name: e.event_name, id: e.event_id, source: e.action_source, url: e.event_source_url, content: e.custom_data && e.custom_data.content_name })),
  })).sort((a, b) => a.dataset.localeCompare(b.dataset));
}

const CASES = [
  ['new contact', () => ghlRoutes()],
  ['repeat contact (already pns2027-registered)', () => ghlRoutes({ existingTags: ['pns2027', 'pns2027-registered'], isNew: false })],
  ['existing contact without the registered tag', () => ghlRoutes({ existingTags: ['pns2027-lead'], isNew: false })],
  ['GHL down (upsert 500)', () => ghlRoutes({ upsertStatus: 500 }).concat([[['POST', /example\.test\/$/], () => ({ json: {} })]])],
  ['GHL off (no PNS token)', () => ghlRoutes(), { GHL_PIT_PNS: '' }],
];
const BODY = { meta_event_id: 'reg_same_id_both_sides', page_url: 'https://preparednotscared.org/?utm_source=facebook', internal: false };

async function run(dir, routes, envOver = {}) {
  const handler = load(dir);
  Object.assign(process.env, envOver);
  const f = mockFetch(routes()); global.fetch = f;
  const restore = quiet();
  const r = await post(handler, reg(BODY), { 'x-forwarded-for': '203.0.113.9', 'user-agent': 'UA' });
  restore();
  return { status: r.statusCode, meta: r.body.meta, meta_datasets: r.body.meta_datasets, calls: metaCalls(f) };
}

test('home sign-up, server side: main vs this build send Meta the same thing for new, repeat and GHL-failure cases', { skip: !hasMain && 'no main checkout at ' + MAIN }, async () => {
  for (const [name, routes, envOver] of CASES) {
    const a = await run(MAIN, routes, envOver);
    const b = await run(HERE, routes, envOver);
    assert.deepEqual(b.calls, a.calls, 'Meta call differs from main: ' + name);
    assert.equal(b.meta, a.meta, 'response.meta differs from main: ' + name);
    assert.deepEqual(b.meta_datasets, a.meta_datasets, 'response.meta_datasets differs from main: ' + name);
    // and the shared expectation: both fire one CompleteRegistration per dataset with the browser's id, every case
    assert.equal(a.calls.length, 2, name); assert.equal(b.calls.length, 2, name);
    for (const c of b.calls) { assert.equal(c.test_event_code, null); assert.deepEqual(c.events.map(e => [e.name, e.id, e.source]), [['CompleteRegistration', 'reg_same_id_both_sides', 'website']]); }
  }
  // non-registration events: neither side sends Meta
  for (const ev of ['messaging_optin', 'readiness_score']) {
    const a = await (async () => { const h = load(MAIN); const f = mockFetch(ghlRoutes()); global.fetch = f; const q = quiet(); await post(h, reg({ ...BODY, event: ev })); q(); return metaCalls(f); })();
    const b = await (async () => { const h = load(HERE); const f = mockFetch(ghlRoutes()); global.fetch = f; const q = quiet(); await post(h, reg({ ...BODY, event: ev })); q(); return metaCalls(f); })();
    assert.deepEqual(b, a, ev); assert.equal(a.length, 0, ev);
  }
  ENV_KEYS.forEach(k => delete process.env[k]);
});

test('home sign-up, browser side: the pixel call in funnel.js is the same as main (every sign-up, not internal, shared event id)', { skip: !hasMain && 'no main checkout at ' + MAIN }, () => {
  const main = fs.readFileSync(path.join(MAIN, 'site/funnel/funnel.js'), 'utf8');
  const here = fs.readFileSync(path.join(HERE, 'site/funnel/funnel.js'), 'utf8');
  const pixel = /if \(window\.fbq && !data\.internal\)[^\n]*\n\s*try \{ window\.pnsFbq && window\.pnsFbq\('CompleteRegistration', \{ content_name: 'pns2027' \}, data\.meta_event_id\); \} catch \(x\) \{\}/;
  assert.match(main, pixel); assert.match(here, pixel);
  assert.equal((here.match(/pnsFbq\('CompleteRegistration'/g) || []).length, (main.match(/pnsFbq\('CompleteRegistration'/g) || []).length);
  assert.ok(!/s\.new === true/.test(here), 'no new-only gate on the browser pixel');
  // same event id generator on the home page (so server + browser deduplicate); /sms alone sends none
  const gen = "'reg_' + (window.crypto && crypto.randomUUID ? crypto.randomUUID() : Date.now() + '_' + Math.random().toString(36).slice(2))";
  assert.ok(main.includes('meta_event_id: ' + gen)); assert.ok(here.includes("meta_event_id: page === 'sms' ? '' : " + gen));
  // head.js: same pixel bootstrap for the home page (the only difference is the /sms opt-out flag)
  const mh = fs.readFileSync(path.join(MAIN, 'site/funnel/head.js'), 'utf8'), hh = fs.readFileSync(path.join(HERE, 'site/funnel/head.js'), 'utf8');
  assert.equal(hh.replace(' && !window.PNS_NO_META) { // PNS_NO_META: /sms, which never had a pixel (set before this file)', ') {'), mh);
  // index.html does not set the /sms flag
  assert.ok(!/PNS_NO_META/.test(fs.readFileSync(path.join(HERE, 'site/index.html'), 'utf8')));
});
