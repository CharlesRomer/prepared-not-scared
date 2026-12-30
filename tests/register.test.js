const test = require('node:test');
const assert = require('node:assert/strict');
const { mockFetch, ghlRoutes, reg, post } = require('./helpers');

const ENV_KEYS = ['GHL_PIT', 'GHL_PIT_PNS', 'GHL_LOCATION_ID', 'SEND_CONFIRMATION_EMAIL', 'META_DATASET_ID', 'META_CAPI_TOKEN', 'META_TEST_EVENT_CODE', 'CDR_SYNC_ENABLED', 'GHL_PIT_CDR', 'GHL_CDR_LOCATION_ID', 'DEPLOY_PRIME_URL'];
let handler, mod;
function fresh(env = {}, routes = ghlRoutes()) {
  ENV_KEYS.forEach(k => delete process.env[k]);
  Object.assign(process.env, env);
  delete require.cache[require.resolve('../netlify/functions/register')];
  delete require.cache[require.resolve('../netlify/functions/lib/ghl')];
  mod = require('../netlify/functions/register');
  handler = mod.handler;
  global.fetch = mockFetch(routes);
  return global.fetch;
}
const quiet = () => { const e = console.error, l = console.log; console.error = () => {}; console.log = () => {}; return () => { console.error = e; console.log = l; }; };

test('rejects non-POST and bad JSON', async () => {
  fresh();
  assert.equal((await handler({ httpMethod: 'GET' })).statusCode, 405);
  assert.equal((await handler({ httpMethod: 'POST', body: '{nope' })).statusCode, 400);
});

test('honeypot: 200 and nothing sent', async () => {
  const f = fresh({ GHL_PIT_PNS: 'tok', META_DATASET_ID: 'd', META_CAPI_TOKEN: 't' });
  const r = await post(handler, reg({ company: 'Acme' }));
  assert.equal(r.statusCode, 200);
  assert.deepEqual(r.body, { ok: true });
  assert.equal(f.calls.length, 0);
});

test('bad email / missing name / unknown event -> 400', async () => {
  fresh();
  assert.equal((await post(handler, reg({ email: 'nope' }))).statusCode, 400);
  assert.equal((await post(handler, reg({ first_name: '', full_name: '' }))).statusCode, 400);
  assert.equal((await post(handler, reg({ event: 'hack' }))).statusCode, 400);
});

test('no env -> 200 with everything skipped, no network', async () => {
  const f = fresh();
  const r = await post(handler, reg());
  assert.equal(r.statusCode, 200);
  assert.deepEqual(r.body, { ok: true, ghl: 'skipped', meta: 'skipped', cdr: 'skipped' });
  assert.equal(f.calls.length, 0);
});

test('GHL: upsert (no tags), custom fields, tags, confirmation email once, sent tag', async () => {
  const f = fresh({ GHL_PIT_PNS: 'tok', SEND_CONFIRMATION_EMAIL: '1' });
  const r = await post(handler, reg({ sms_consent: true, sms_consent_at: '2026-12-15T10:00:00Z', sms_consent_version: 'sms_v4_events', sms_consent_text: 'Yes, text me event reminders. I agree…' }));
  assert.equal(r.body.ghl, 'ok');
  const up = f.calls.find(c => c.url.endsWith('/contacts/upsert'));
  assert.equal(up.headers.Authorization, 'Bearer tok');
  assert.equal(up.headers.Version, '2021-07-28');
  assert.equal(up.body.locationId, 'TVXBIkNqrQ4ZS0UvnoKk');
  assert.equal(up.body.email, 'test@example.com');
  assert.equal(up.body.phone, '+15550100101');
  assert.equal(up.body.firstName, 'Test');
  assert.equal(up.body.lastName, 'Person');
  assert.equal(up.body.tags, undefined, 'upsert must not send tags (it would replace them)');
  assert.deepEqual(up.body.customFields.sort((a, b) => a.id.localeCompare(b.id)), [
    { id: 'f_page', field_value: 'https://preparednotscared.org/?utm_source=meta' },
    { id: 'f_events', field_value: 'true' }, // Viktor's new field (Dec 30); the old f_sms* are never written again
    { id: 'f_events_at', field_value: '2026-12-15T10:00:00Z' },
    { id: 'f_events_text', field_value: 'Yes, text me event reminders. I agree…' },
    { id: 'f_events_page', field_value: 'https://preparednotscared.org/?utm_source=meta' }, // the page the consent was given on
    { id: 'f_events_v', field_value: 'sms_v4_events' },
    { id: 'f_utm', field_value: 'meta' },
    { id: 'f_utm_campaign', field_value: '' }, // ad set is written whole: missing ones blanked
    { id: 'f_utm_content', field_value: '' },
  ].concat([{ id: 'f_ad_id', field_value: '' }, { id: 'f_placement', field_value: '' }, { id: 'f_utm_id', field_value: '' }]).sort((a, b) => a.id.localeCompare(b.id)));
  const tagCalls = f.calls.filter(c => /\/contacts\/c1\/tags$/.test(c.url)).map(c => c.body.tags);
  assert.deepEqual(tagCalls[0], ['pns2027', 'pns2027-registered', 'pns2027-sms-optin']);
  assert.deepEqual(tagCalls[1], ['pns2027-confirmation-sent']);
  const mail = f.calls.find(c => c.url.endsWith('/conversations/messages'));
  assert.equal(mail.body.type, 'Email');
  assert.equal(mail.body.contactId, 'c1');
  assert.equal(mail.body.emailFrom, 'Dr. Stella Immanuel <stella@preparednotscared.org>');
  assert.equal(mail.body.subject, "You're in. Your 4 nights start Jan 19");
  assert.match(mail.body.html, /Hi Test,/);
  assert.match(mail.body.html, /https:\/\/preparednotscared\.org\/live/);
});

test('GHL_PIT fallback works when GHL_PIT_PNS is not set', async () => {
  const f = fresh({ GHL_PIT: 'old', GHL_LOCATION_ID: 'LOC2' });
  const r = await post(handler, reg());
  assert.equal(r.body.ghl, 'ok');
  const up = f.calls.find(c => c.url.endsWith('/contacts/upsert'));
  assert.equal(up.headers.Authorization, 'Bearer old');
  assert.equal(up.body.locationId, 'LOC2');
});

test('email not sent when the flag is off, or the contact already has the sent tag', async () => {
  let f = fresh({ GHL_PIT_PNS: 'tok' });
  await post(handler, reg());
  assert.equal(f.calls.filter(c => c.url.endsWith('/conversations/messages')).length, 0);

  f = fresh({ GHL_PIT_PNS: 'tok', SEND_CONFIRMATION_EMAIL: '1' }, ghlRoutes({ existingTags: ['PNS2027-Confirmation-Sent'], isNew: false }));
  const r = await post(handler, reg());
  assert.equal(r.body.ghl, 'ok');
  assert.equal(f.calls.filter(c => c.url.endsWith('/conversations/messages')).length, 0);
});

test('double tap in the same container sends one email', async () => {
  const f = fresh({ GHL_PIT_PNS: 'tok', SEND_CONFIRMATION_EMAIL: '1' });
  await Promise.all([post(handler, reg()), post(handler, reg())]);
  assert.equal(f.calls.filter(c => c.url.endsWith('/conversations/messages')).length, 1);
});

test('no phone / invalid phone: consent dropped, phone_raw kept, no phone sent', async () => {
  const f = fresh({ GHL_PIT_PNS: 'tok' });
  await post(handler, reg({ phone: '5550100', phone_raw: '555 0100', sms_consent: true, sms_consent_version: 'sms_v3' }));
  const up = f.calls.find(c => c.url.endsWith('/contacts/upsert'));
  assert.equal(up.body.phone, undefined);
  assert.ok(!up.body.customFields.some(x => x.id === 'f_sms'));
  const tags = f.calls.find(c => /\/tags$/.test(c.url)).body.tags;
  assert.ok(!tags.includes('pns2027-sms-optin'));
});

test('GHL 500 (after retry) -> still 200, ghl failed', async () => {
  const restore = quiet();
  const f = fresh({ GHL_PIT_PNS: 'tok' }, ghlRoutes({ upsertStatus: 500 }));
  const r = await post(handler, reg());
  restore();
  assert.equal(r.statusCode, 200);
  assert.equal(r.body.ok, true);
  assert.equal(r.body.ghl, 'failed');
  assert.equal(f.calls.filter(c => c.url.endsWith('/contacts/upsert')).length, 2, 'one retry on 5xx');
});

test('GHL rejects the phone (422): retried once without the phone, lead kept', async () => {
  const restore = quiet();
  let n = 0;
  const routes = ghlRoutes();
  routes.unshift([['POST', /\/contacts\/upsert$/], ({ body }) => (++n === 1 ? { status: 422, json: { message: 'invalid phone' } } : { json: { new: true, contact: { id: 'c9', tags: [] } } })]);
  const f = fresh({ GHL_PIT_PNS: 'tok' }, routes);
  const r = await post(handler, reg());
  restore();
  assert.equal(r.body.ghl, 'ok');
  const ups = f.calls.filter(c => c.url.endsWith('/contacts/upsert'));
  assert.equal(ups.length, 2);
  assert.equal(ups[0].body.phone, '+15550100101');
  assert.equal(ups[1].body.phone, undefined);
});

test('GHL 4xx on a bare contact (nothing optional to drop) is not retried', async () => {
  const restore = quiet();
  const f = fresh({ GHL_PIT_PNS: 'tok' }, ghlRoutes({ upsertStatus: 422 }));
  const r = await post(handler, reg({ phone: '', timezone: '', phone_country: '' }));
  restore();
  assert.equal(r.body.ghl, 'failed');
  assert.equal(f.calls.filter(c => c.url.endsWith('/contacts/upsert')).length, 1);
});

test('GHL rejects an optional value (no phone, odd time zone): retried once without time zone + country', async () => {
  const restore = quiet();
  let n = 0;
  const routes = ghlRoutes();
  routes.unshift([['POST', /\/contacts\/upsert$/], () => (++n === 1 ? { status: 422, json: { message: 'invalid timezone' } } : { json: { new: true, contact: { id: 'c8', tags: [] } } })]);
  const f = fresh({ GHL_PIT_PNS: 'tok' }, routes);
  const r = await post(handler, reg({ phone: '', timezone: 'Etc/Bogus', phone_country: 'ng' }));
  restore();
  assert.equal(r.body.ghl, 'ok');
  const ups = f.calls.filter(c => c.url.endsWith('/contacts/upsert'));
  assert.equal(ups.length, 2);
  assert.equal(ups[0].body.timezone, 'Etc/Bogus');
  assert.equal(ups[1].body.timezone, undefined);
  assert.equal(ups[1].body.country, undefined);
  assert.equal(ups[1].body.email, 'test@example.com');
});

test('email failure -> ghl failed, no sent tag', async () => {
  const restore = quiet();
  const f = fresh({ GHL_PIT_PNS: 'tok', SEND_CONFIRMATION_EMAIL: '1' }, ghlRoutes({ emailStatus: 400 }));
  const r = await post(handler, reg());
  restore();
  assert.equal(r.body.ghl, 'failed');
  assert.ok(!f.calls.some(c => c.body && c.body.tags && c.body.tags.includes('pns2027-confirmation-sent')));
});

test('internal registration gets the internal tag', async () => {
  const f = fresh({ GHL_PIT_PNS: 'tok' });
  await post(handler, reg({ internal: true }));
  assert.ok(f.calls.find(c => /\/tags$/.test(c.url)).body.tags.includes('pns2027-internal'));
});

test('Meta CAPI: hashed user data, shared event id, IP/UA, test code', async () => {
  const f = fresh({ GHL_PIT_PNS: 'tok', META_DATASET_ID: '123', META_CAPI_TOKEN: 'sekret', META_TEST_EVENT_CODE: 'TEST1' });
  const restore = quiet();
  const r = await post(handler, reg({ fbp: 'fb.1.1.2', fbc: 'fb.1.1.abc' }));
  assert.equal(r.body.new, true);
  restore();
  assert.equal(r.body.meta, 'ok');
  const c = f.calls.find(x => x.url.includes('graph.facebook.com'));
  assert.match(c.url, /\/v21\.0\/123\/events\?access_token=sekret$/);
  const ev = c.body.data[0];
  const { sha256 } = require('../netlify/functions/lib/meta');
  assert.equal(c.body.test_event_code, 'TEST1');
  assert.equal(ev.event_name, 'CompleteRegistration');
  assert.equal(ev.event_id, 'reg_abc');
  assert.equal(ev.action_source, 'website');
  assert.equal(ev.event_source_url, 'https://preparednotscared.org/?utm_source=meta');
  assert.deepEqual(ev.user_data.em, [sha256('test@example.com')]);
  assert.deepEqual(ev.user_data.ph, [sha256('15550100101')]);
  assert.deepEqual(ev.user_data.fn, [sha256('test')]);
  assert.deepEqual(ev.user_data.ln, [sha256('person')]);
  assert.equal(ev.user_data.client_ip_address, '1.2.3.4');
  assert.equal(ev.user_data.client_user_agent, 'UA');
  assert.equal(ev.user_data.fbp, 'fb.1.1.2');
  assert.equal(ev.user_data.fbc, 'fb.1.1.abc');
  assert.deepEqual(ev.custom_data, { content_name: 'pns2027' });
});

test('Meta: internal browser and missing event id skip CAPI', async () => {
  let f = fresh({ META_DATASET_ID: '123', META_CAPI_TOKEN: 'sekret' });
  let r = await post(handler, reg({ internal: true }));
  assert.equal(r.body.meta, 'skipped');
  r = await post(handler, reg({ meta_event_id: '' }));
  assert.equal(r.body.meta, 'skipped');
  assert.equal(f.calls.length, 0);
});

test('CDR sync: skipped for sms_v3 even with flag + token', async () => {
  const f = fresh({ CDR_SYNC_ENABLED: '1', GHL_PIT_CDR: 'cdr' });
  const r = await post(handler, reg({ sms_consent: true, sms_consent_version: 'sms_v3', sms_consent_text: 'x' }));
  assert.equal(r.body.cdr, 'skipped');
  assert.equal(f.calls.length, 0);
});

test('CDR sync: skipped without the flag, without the token, or without consent', async () => {
  let f = fresh({ GHL_PIT_CDR: 'cdr' });
  assert.equal((await post(handler, reg({ sms_consent: true, sms_consent_version: 'sms_v4' }))).body.cdr, 'skipped');
  f = fresh({ CDR_SYNC_ENABLED: '1' });
  assert.equal((await post(handler, reg({ sms_consent: true, sms_consent_version: 'sms_v4' }))).body.cdr, 'skipped');
  f = fresh({ CDR_SYNC_ENABLED: '1', GHL_PIT_CDR: 'cdr' });
  assert.equal((await post(handler, reg({ sms_consent: false, sms_consent_version: 'sms_v4' }))).body.cdr, 'skipped');
  assert.equal(f.calls.length, 0);
});

test('CDR sync: runs only for a consent version naming CDR + flag + token, in the CDR location, only the opt-in tag, no email', async () => {
  let f = fresh({ CDR_SYNC_ENABLED: '1', GHL_PIT_CDR: 'cdr' }, ghlRoutes({ prefix: '' }));
  assert.equal((await post(handler, reg({ sms_consent: true, sms_consent_version: 'sms_v4_events', sms_consent_text: 'PRGN wording' }))).body.cdr, 'skipped', 'sms_v4_events names PRGN only');
  f = fresh({ CDR_SYNC_ENABLED: '1', GHL_PIT_CDR: 'cdr', SEND_CONFIRMATION_EMAIL: '1' }, ghlRoutes({ prefix: '' }));
  const r = await post(handler, reg({ sms_consent: true, sms_consent_at: '2026-12-15T10:00:00Z', sms_consent_version: 'sms_cdr_v1', sms_consent_text: 'CDR wording' }));
  assert.equal(r.body.cdr, 'ok');
  assert.equal(r.body.ghl, 'skipped'); // no PNS token in this test
  const up = f.calls.find(c => c.url.endsWith('/contacts/upsert'));
  assert.equal(up.headers.Authorization, 'Bearer cdr');
  assert.equal(up.body.locationId, 'DFP2ZxMAUJBlGkoQlwyI');
  assert.equal(up.body.phone, '+15550100101');
  const ids = up.body.customFields.map(x => x.id).sort();
  assert.deepEqual(ids, ['f_events', 'f_events_at', 'f_events_text', 'f_events_v', 'f_page']); // consent + landing page; no UTMs
  const tags = f.calls.filter(c => /\/tags$/.test(c.url)).map(c => c.body.tags);
  assert.deepEqual(tags, [['pns2027-sms-optin']]);
  assert.equal(f.calls.filter(c => c.url.endsWith('/conversations/messages')).length, 0);
});

test('vip_checkout_started: tag only, no email, no CAPI', async () => {
  const f = fresh({ GHL_PIT_PNS: 'tok', SEND_CONFIRMATION_EMAIL: '1', META_DATASET_ID: '1', META_CAPI_TOKEN: 't' });
  const r = await post(handler, { event: 'vip_checkout_started', email: 'a@b.co' });
  assert.deepEqual(r.body, { ok: true, ghl: 'ok', meta: 'skipped', cdr: 'skipped' });
  assert.deepEqual(f.calls.find(c => /\/tags$/.test(c.url)).body.tags, ['pns2027-vip-checkout-started']);
  assert.equal(f.calls.filter(c => /messages|facebook/.test(c.url)).length, 0);
});

test('a token never appears in logs', async () => {
  const logs = [];
  const e = console.error, l = console.log;
  console.error = (...a) => logs.push(a.join(' ')); console.log = (...a) => logs.push(a.join(' '));
  fresh({ GHL_PIT_PNS: 'SECRET-PIT', META_DATASET_ID: '1', META_CAPI_TOKEN: 'SECRET-CAPI' }, ghlRoutes({ upsertStatus: 500 }));
  await post(handler, reg());
  console.error = e; console.log = l;
  assert.ok(logs.length > 0);
  assert.ok(!logs.some(x => x.includes('SECRET')));
});

test('single-word and non-ASCII names register fine', async () => {
  const f = fresh({ GHL_PIT_PNS: 'tok' });
  let r = await post(handler, reg({ first_name: 'Chiamaka', last_name: '', full_name: 'Chiamaka' }));
  assert.equal(r.statusCode, 200);
  let up = f.calls.filter(c => c.url.endsWith('/contacts/upsert')).pop();
  assert.equal(up.body.firstName, 'Chiamaka');
  assert.equal(up.body.lastName, undefined);
  r = await post(handler, reg({ first_name: 'Adébáyọ̀', last_name: 'Ọláòlúwa', full_name: 'Adébáyọ̀ Ọláòlúwa', phone: '+2348031234567', phone_country: 'ng' }));
  assert.equal(r.statusCode, 200);
  up = f.calls.filter(c => c.url.endsWith('/contacts/upsert')).pop();
  assert.equal(up.body.firstName, 'Adébáyọ̀');
  assert.equal(up.body.phone, '+2348031234567');
  assert.equal(up.body.country, 'NG');
});

test('ad attribution: first sign-up writes pns_first_* once; utm fields on the upsert', async () => {
  const f = fresh({ GHL_PIT_PNS: 'tok' });
  await post(handler, reg({ utm_content: 'ad_123', utm_campaign: 'pns_reg_us', utm_term: 'us' }));
  const up = f.calls.find(c => c.url.endsWith('/contacts/upsert'));
  assert.ok(up.body.customFields.some(x => x.id === 'f_utm_content' && x.field_value === 'ad_123'), 'latest ad on the upsert');
  const put = f.calls.filter(c => c.method === 'PUT');
  assert.equal(put.length, 1);
  assert.ok(put[0].url.endsWith('/contacts/c1'));
  assert.deepEqual(put[0].body.customFields.map(x => x.id).sort(), ['f_first_at', 'f_first_content', 'f_first_page', 'f_first_utm']);
  assert.equal(put[0].body.customFields.find(x => x.id === 'f_first_content').field_value, 'ad_123');
});

test('ad attribution: a repeat sign-up (already tagged) never overwrites pns_first_*', async () => {
  const f = fresh({ GHL_PIT_PNS: 'tok' }, ghlRoutes({ existingTags: ['pns2027', 'pns2027-registered'], existingFields: [{ id: 'f_first_utm', value: 'meta' }, { id: 'f_first_content', value: 'ad_1' }] }));
  await post(handler, reg({ utm_source: 'meta', utm_content: 'ad_999' }));
  assert.equal(f.calls.filter(c => c.method === 'PUT').length, 0);
  const up = f.calls.find(c => c.url.endsWith('/contacts/upsert'));
  assert.ok(up.body.customFields.some(x => x.id === 'f_utm_content' && x.field_value === 'ad_999'), 'latest ad still updated');
});

// ---- Readiness Score v2 (event score_completed) ----
// 30 answers: faith 4,4,4 (100) · supplies 1,0,2 (25) · the rest 3,3,3 (75). Total 12 + 3 + 24*3 = 87 -> 72.5 -> 73%.
const ANSWERS = ['4', '4', '4', '1', '0', '2'].concat(Array(24).fill('3')).join(',');
const score = (over = {}) => Object.assign({
  event: 'score_completed', email: 'Score@Example.com', first_name: '', pns_rs_version: 'rs_v2_stella30',
  pns_rs_answers: ANSWERS, pns_rs_pct: 73, pns_rs_band: 'growing', pns_rs_lowest_area: 'supplies', pns_rs_night: 4, pns_rs_priority_count: 2,
  pns_rs_area_1: 100, pns_rs_area_2: 25, pns_rs_area_3: 75, pns_rs_area_4: 75, pns_rs_area_5: 75, pns_rs_area_6: 75,
  pns_rs_area_7: 75, pns_rs_area_8: 75, pns_rs_area_9: 75, pns_rs_area_10: 75,
  pns_rs_home: 'rural', pns_rs_people: '3_4', pns_rs_depends: 'children,parents', pns_rs_worry: 'power,cyber', pns_rs_held_back: 'start',
  pns_rs_budget: '500_2000', pns_rs_ready: 'now', pns_rs_trained: 'no', pns_rs_at: '2026-12-19T10:00:00.000Z', internal: false,
}, over);

test('score: PNS upsert with the pns_rs_* fields + tags only; no email, no Meta, no CDR, no first-ad write; name optional', async () => {
  const f = fresh({ GHL_PIT_PNS: 'tok', SEND_CONFIRMATION_EMAIL: '1', META_DATASET_ID: 'd', META_CAPI_TOKEN: 't', CDR_SYNC_ENABLED: '1', GHL_PIT_CDR: 'cdr' });
  const r = await post(handler, score());
  assert.equal(r.statusCode, 200);
  assert.deepEqual(r.body, { ok: true, ghl: 'ok', meta: 'skipped', cdr: 'skipped' });
  const ups = f.calls.filter(c => c.url.endsWith('/contacts/upsert'));
  assert.equal(ups.length, 1, 'PNS only');
  assert.equal(ups[0].headers.Authorization, 'Bearer tok');
  assert.equal(ups[0].body.email, 'score@example.com');
  assert.equal(ups[0].body.phone, undefined);
  assert.equal(ups[0].body.firstName, undefined, 'no name sent -> none written');
  const cf = Object.fromEntries(ups[0].body.customFields.map(x => [x.id.replace(/^f_rs_/, ''), x.field_value]));
  assert.deepEqual(cf, {
    version: 'rs_v2_stella30', pct: '73', band: 'growing', lowest_area: 'supplies', night: '4', priority_count: '2', answers: ANSWERS,
    area_1: '100', area_2: '25', area_3: '75', area_4: '75', area_5: '75', area_6: '75', area_7: '75', area_8: '75', area_9: '75', area_10: '75',
    home: 'rural', people: '3_4', depends: 'children,parents', worry: 'power,cyber', held_back: 'start', budget: '500_2000', ready: 'now',
    at: '2026-12-19T10:00:00.000Z',
  }, 'pns_rs_trained is not in this GHL yet -> skipped, the rest written');
  const tags = f.calls.filter(c => /\/tags$/.test(c.url)).map(c => c.body.tags);
  assert.deepEqual(tags, [['pns2027-score-done', 'pns2027-score-growing', 'pns2027-lowest-supplies',
    'pns_home_rural', 'pns_people_3_4', 'pns_dep_children', 'pns_dep_parents', 'pns_worry_power', 'pns_worry_cyber',
    'pns_heldback_start', 'pns_budget_500_2000', 'pns_ready_now', 'pns_trained_no', 'pns2027-hot-lead']]);
  assert.equal(f.calls.filter(c => c.url.endsWith('/conversations/messages')).length, 0, 'no email');
  assert.equal(f.calls.filter(c => /graph\.facebook\.com/.test(c.url)).length, 0, 'no CAPI');
  assert.equal(f.calls.filter(c => c.method === 'PUT').length, 0, 'no pns_first_* write');
});

test('score: the server recomputes from the answers; only the answers are required; name + internal tag', async () => {
  const f = fresh({ GHL_PIT_PNS: 'tok' });
  const lean = score({ first_name: 'Angela', internal: true, pns_rs_ready: 'looking', pns_rs_trained: '', pns_rs_depends: 'none', pns_rs_worry: 'war',
    pns_rs_answers: Array(30).fill('1').join(',') });
  ['pns_rs_pct', 'pns_rs_band', 'pns_rs_lowest_area', 'pns_rs_night', 'pns_rs_priority_count'].concat(Array.from({ length: 10 }, (_, k) => 'pns_rs_area_' + (k + 1))).forEach(k => delete lean[k]);
  assert.equal((await post(handler, lean)).statusCode, 200);
  const up = f.calls.find(c => c.url.endsWith('/contacts/upsert')).body;
  assert.equal(up.firstName, 'Angela');
  const cf = Object.fromEntries(up.customFields.map(x => [x.id.replace(/^f_rs_/, ''), x.field_value]));
  assert.equal(cf.pct, '25'); assert.equal(cf.band, 'getting_started'); assert.equal(cf.lowest_area, 'faith'); assert.equal(cf.night, '1');
  assert.equal(cf.priority_count, '30'); assert.equal(cf.area_7, '25');
  assert.deepEqual(f.calls.find(c => /\/tags$/.test(c.url)).body.tags, ['pns2027-score-done', 'pns2027-score-getting-started', 'pns2027-lowest-faith',
    'pns_home_rural', 'pns_people_3_4', 'pns_dep_none', 'pns_worry_war', 'pns_heldback_start', 'pns_budget_500_2000', 'pns_ready_looking', 'pns2027-internal']);
});

test('score: strict validation -> 400 (answers, numbers that disagree, household allow-lists, version); honeypot; no env', async () => {
  let f = fresh({ GHL_PIT_PNS: 'tok' });
  const bad = [
    { pns_rs_answers: ANSWERS + ',4' }, { pns_rs_answers: ANSWERS.slice(0, -2) }, { pns_rs_answers: ANSWERS.replace(/^4/, '5') },
    { pns_rs_answers: '' }, { pns_rs_answers: ANSWERS.replace(/^4/, 'x') },
    { pns_rs_pct: 99 }, { pns_rs_band: 'well_prepared' }, { pns_rs_band: 'hacker' }, { pns_rs_lowest_area: 'faith' }, { pns_rs_night: 2 },
    { pns_rs_priority_count: 0 }, { pns_rs_area_2: 30 },
    { pns_rs_home: 'castle' }, { pns_rs_home: '' }, { pns_rs_home: 'house,apt' }, { pns_rs_people: '7' }, { pns_rs_depends: 'none,pets' },
    { pns_rs_worry: 'power,war,cyber' }, { pns_rs_worry: '' }, { pns_rs_held_back: 'lazy' }, { pns_rs_budget: '997' }, { pns_rs_ready: '' },
    { pns_rs_trained: 'maybe' }, { pns_rs_version: 'rs_v1_pack20' }, { pns_rs_version: '' },
    { email: 'nope' },
  ];
  for (const over of bad) assert.equal((await post(handler, score(over))).statusCode, 400, JSON.stringify(over));
  assert.equal(f.calls.length, 0, 'nothing sent for any of them');
  const old = { event: 'score_completed', email: 'a@b.co', score_version: 'rs_v1_pack20', score_band: 'partway', score_start_area: 'water', score_answers: 'w1a=2' };
  assert.equal((await post(handler, old)).statusCode, 400, 'a v1 post (old tab) is refused');
  const hp = await post(handler, score({ company: 'bot' }));
  assert.deepEqual(hp.body, { ok: true });
  assert.equal(f.calls.length, 0);
  f = fresh();
  const r = await post(handler, score());
  assert.deepEqual(r.body, { ok: true, ghl: 'skipped', meta: 'skipped', cdr: 'skipped' });
  assert.equal(f.calls.length, 0);
});

test('score: length caps (a huge field is cut, never stored whole)', async () => {
  const f = fresh({ GHL_PIT_PNS: 'tok' });
  assert.equal((await post(handler, score({ pns_rs_home: 'house'.repeat(1000) }))).statusCode, 400);
  assert.equal((await post(handler, score({ first_name: 'A'.repeat(500) }))).statusCode, 200);
  assert.equal(f.calls.find(c => c.url.endsWith('/contacts/upsert')).body.firstName.length, 80);
  assert.equal((await post(handler, score({ pns_rs_at: 'x'.repeat(500) }))).statusCode, 200, 'a bad time is replaced by now');
});

test('ad set is written whole: a sign-up with fewer UTMs blanks the rest (no mixing two ads)', async () => {
  const f = fresh({ GHL_PIT_PNS: 'tok' });
  await post(handler, reg({ utm_source: 'meta', utm_content: 'ad_2', utm_campaign: '', utm_medium: '', utm_term: '', fbclid: '' }));
  const fields = f.calls.find(c => c.url.endsWith('/contacts/upsert')).body.customFields;
  assert.equal(fields.find(x => x.id === 'f_utm').field_value, 'meta');
  assert.equal(fields.find(x => x.id === 'f_utm_content').field_value, 'ad_2');
  assert.equal(fields.find(x => x.id === 'f_utm_campaign').field_value, '', 'missing campaign is sent blank');
  assert.ok(!fields.some(x => x.id === 'f_sms'), 'other empty fields (consent) are still left alone');
});

// ---- messaging_optin: the second chance for texts on /confirmed (Accounts, Dec 18) ----
const optin = (over = {}) => Object.assign({
  event: 'messaging_optin', email: 'Test@Example.com', phone: '+15550100101', phone_country: 'us',
  sms_consent: true, sms_consent_at: '2026-12-18T23:00:00.000Z', sms_consent_version: 'sms_v3', sms_consent_text: 'Yes, text me. I agree…',
  page_url: 'https://preparednotscared.org/confirmed', internal: false, company: '',
}, over);

test('optin: consent fields + its own page, opt-in tags; no ad fields, no email, no Meta, no CDR', async () => {
  const f = fresh({ GHL_PIT_PNS: 'tok', SEND_CONFIRMATION_EMAIL: '1', META_DATASET_ID: 'd', META_CAPI_TOKEN: 't', CDR_SYNC_ENABLED: '1', GHL_PIT_CDR: 'cdr' });
  const r = await post(handler, optin());
  assert.deepEqual(r.body, { ok: true, ghl: 'ok', meta: 'skipped', cdr: 'skipped' });
  const up = f.calls.find(c => c.url.endsWith('/contacts/upsert'));
  assert.equal(up.body.email, 'test@example.com');
  assert.equal(up.body.phone, '+15550100101');
  assert.equal(up.body.firstName, undefined);
  const cf = Object.fromEntries(up.body.customFields.map(x => [x.id, x.field_value]));
  // this is the old /confirmed tab's payload (sms_v3): saved in the old fields, exactly as live main (PM, Dec 30)
  assert.deepEqual(cf, { f_sms: 'true', f_sms_v: 'sms_v3', f_sms_at: '2026-12-18T23:00:00.000Z', f_sms_text: 'Yes, text me. I agree…', f_sms_page: 'https://preparednotscared.org/confirmed' });
  // the new /confirmed box (sms_v5_events) goes to the events fields
  const f2 = fresh({ GHL_PIT_PNS: 'tok' });
  await post(handler, optin({ sms_consent_version: 'sms_v5_events' }));
  const cf2 = Object.fromEntries(f2.calls.find(c => c.url.endsWith('/contacts/upsert')).body.customFields.map(x => [x.id, x.field_value]));
  assert.deepEqual(cf2, { f_events: 'true', f_events_v: 'sms_v5_events', f_events_at: '2026-12-18T23:00:00.000Z', f_events_text: 'Yes, text me. I agree…', f_events_page: 'https://preparednotscared.org/confirmed' });
  const tags = f.calls.find(c => c.url.endsWith('/tags')).body.tags;
  assert.deepEqual(tags, ['pns2027-sms-optin', 'pns2027-optin-thankyou']);
  assert.equal(f.calls.filter(c => c.url.endsWith('/tags')).length, 1);
  assert.ok(!f.calls.some(c => /conversations\/messages|graph\.facebook\.com/.test(c.url)), 'no email, no Meta');
  assert.ok(!f.calls.some(c => c.method === 'PUT'), 'no first-sign-up write');
  assert.ok(!f.calls.some(c => c.body && c.body.locationId && c.body.locationId !== 'TVXBIkNqrQ4ZS0UvnoKk'), 'nothing to CDR');
});

test('optin: WhatsApp gets its own fields + tag; internal tag', async () => {
  const f = fresh({ GHL_PIT_PNS: 'tok' });
  const r = await post(handler, optin({ phone: '+447700900123', phone_country: 'gb', sms_consent: false, whatsapp_consent: true, whatsapp_consent_version: 'whatsapp_v2', whatsapp_consent_text: 'Yes, message me on WhatsApp…', internal: true }));
  assert.equal(r.body.ghl, 'ok');
  const cf = Object.fromEntries(f.calls.find(c => c.url.endsWith('/contacts/upsert')).body.customFields.map(x => [x.id, x.field_value]));
  assert.deepEqual(cf, { f_wa: 'true', f_wa_page: 'https://preparednotscared.org/confirmed' });
  assert.deepEqual(f.calls.find(c => c.url.endsWith('/tags')).body.tags, ['pns2027-whatsapp-optin', 'pns2027-optin-thankyou', 'pns2027-internal']);
});

test('optin: no consent, no usable phone, or bad email -> 400; honeypot -> 200 and nothing sent', async () => {
  const f = fresh({ GHL_PIT_PNS: 'tok' });
  assert.equal((await post(handler, optin({ sms_consent: false }))).statusCode, 400);
  assert.equal((await post(handler, optin({ phone: '555' }))).statusCode, 400);
  assert.equal((await post(handler, optin({ email: 'nope' }))).statusCode, 400);
  const hp = await post(handler, optin({ company: 'Acme' }));
  assert.deepEqual(hp.body, { ok: true });
  assert.equal(f.calls.length, 0);
});

test('optin: GHL rejects the phone (422) -> retried once without it, number kept in pns_phone_raw', async () => {
  let n = 0;
  const routes = ghlRoutes();
  routes.unshift([['POST', /\/contacts\/upsert$/], ({ body }) => (n++ === 0 ? { status: 422, json: { message: 'bad phone' } } : { json: { contact: { id: 'c1', tags: [] } } })]);
  const f = fresh({ GHL_PIT_PNS: 'tok' }, routes);
  const restore = quiet();
  const r = await post(handler, optin());
  restore();
  assert.equal(r.body.ghl, 'ok');
  const ups = f.calls.filter(c => c.url.endsWith('/contacts/upsert'));
  assert.equal(ups.length, 2);
  assert.equal(ups[1].body.phone, undefined);
  assert.ok(ups[1].body.customFields.some(x => x.id === 'f_raw' && x.field_value === '+15550100101'));
});

test('registration: each consent keeps the page it was given on', async () => {
  const f = fresh({ GHL_PIT_PNS: 'tok' });
  await post(handler, reg({ sms_consent: true, sms_consent_at: '2026-12-18T10:00:00Z', sms_consent_version: 'sms_v5_events', sms_consent_text: 'Yes, text me.' }));
  const cf = Object.fromEntries(f.calls.find(c => c.url.endsWith('/contacts/upsert')).body.customFields.map(x => [x.id, x.field_value]));
  assert.equal(cf.f_events_page, 'https://preparednotscared.org/?utm_source=meta');
  assert.equal(cf.f_sms_page, undefined, 'old field untouched for a v5 payload');
  assert.equal(cf.f_wa_page, undefined);
});

// Shared phone (Charles's test, Dec 24): a new email on a phone that already belongs to another contact gets its own
// contact (no phone on it, number in pns_phone_raw, tag pns2027-shared-phone), so the confirmation fires for them too.
test('shared phone: second registrant becomes their own contact without the phone', async () => {
  const f = fresh({ GHL_PIT_PNS: 'tok' }, ghlRoutes({ owners: { phone: { id: 'c_other', email: 'spouse@example.com', phone: '+15550100101' } } }));
  const res = await post(handler, reg({ email: 'me@example.com' }));
  assert.equal(res.body.ghl, 'ok');
  const up = f.calls.find(c => c.url.endsWith('/contacts/upsert'));
  assert.equal(up.body.email, 'me@example.com');
  assert.equal(up.body.phone, undefined, 'no phone on the new contact');
  assert.ok(up.body.customFields.some(x => x.field_value === '+15550100101'), 'number kept in pns_phone_raw');
  const tags = f.calls.find(c => /\/tags$/.test(c.url)).body.tags;
  assert.ok(tags.includes('pns2027-shared-phone') && tags.includes('pns2027-registered'));
  const lookups = f.calls.filter(c => c.url.includes('/contacts/search/duplicate'));
  assert.equal(lookups.length, 2, 'email lookup, then phone lookup');
});

test('same person again (email already known): plain upsert with the phone, no phone lookup', async () => {
  const f = fresh({ GHL_PIT_PNS: 'tok' }, ghlRoutes({ owners: { email: { id: 'c1', email: 'test@example.com', phone: '+15550100101' }, phone: { id: 'c_other', email: 'x@example.com' } } }));
  await post(handler, reg());
  const up = f.calls.find(c => c.url.endsWith('/contacts/upsert'));
  assert.equal(up.body.phone, '+15550100101');
  assert.equal(f.calls.filter(c => c.url.includes('/contacts/search/duplicate')).length, 1);
  assert.ok(!f.calls.find(c => /\/tags$/.test(c.url)).body.tags.includes('pns2027-shared-phone'));
});

test('phone free (nobody has it): plain upsert with the phone', async () => {
  const f = fresh({ GHL_PIT_PNS: 'tok' }, ghlRoutes());
  await post(handler, reg());
  assert.equal(f.calls.find(c => c.url.endsWith('/contacts/upsert')).body.phone, '+15550100101');
});

test('duplicate lookup broken (500): falls back to plain upsert, lead still saved', async () => {
  const routes = ghlRoutes(); routes[0] = [['GET', /\/contacts\/search\/duplicate\?/], () => ({ status: 500, json: {} })];
  const f = fresh({ GHL_PIT_PNS: 'tok' }, routes);
  const res = await post(handler, reg());
  assert.equal(res.body.ghl, 'ok');
  assert.equal(f.calls.find(c => c.url.endsWith('/contacts/upsert')).body.phone, '+15550100101');
});


// Exact ad (Viktor, Dec 29): ad_id / adset_id / placement travel like the utm fields, latest on the upsert, first once.
test('ad attribution: ad_id + placement on the upsert, pns_first_ad_id on the first sign-up only', async () => {
  let f = fresh({ GHL_PIT_PNS: 'tok' });
  await post(handler, reg({ utm_campaign: 'pns27_tomi_test_us', utm_content: 'PNS-140', ad_id: '1200999', adset_id: '1200111', placement: 'Instagram_Reels' }));
  const up = f.calls.find(c => c.url.endsWith('/contacts/upsert')).body.customFields;
  assert.equal(up.find(x => x.id === 'f_ad_id').field_value, '1200999');
  assert.equal(up.find(x => x.id === 'f_placement').field_value, 'Instagram_Reels');
  const put = f.calls.filter(c => c.method === 'PUT' && /\/contacts\/c1$/.test(c.url));
  assert.equal(put[0].body.customFields.find(x => x.id === 'f_first_ad_id').field_value, '1200999');
  f = fresh({ GHL_PIT_NS: '', GHL_PIT_PNS: 'tok' }, ghlRoutes({ existingTags: ['pns2027-registered'], existingFields: [{ id: 'f_first_ad_id', value: '1200999' }] }));
  await post(handler, reg({ ad_id: '555' }));
  assert.equal(f.calls.filter(c => c.method === 'PUT' && /\/contacts\/c1$/.test(c.url)).length, 0, 'repeat sign-up: first ad untouched');
  assert.equal(f.calls.find(c => c.url.endsWith('/contacts/upsert')).body.customFields.find(x => x.id === 'f_ad_id').field_value, '555', 'latest ad updated');
});


// Viktor's audit (Dec 29): 9 contacts had utm_id / utm_source in the landing URL but no first source. Cause: the first
// sign-up came in untagged (first fields skipped as empty), a later tagged sign-up only updated the LATEST fields.
// Fix: a tagged repeat sign-up reads the contact once and fills pns_first_* if they are still empty. utm_id is a key now.
test('first-source fix: tagged repeat sign-up fills EMPTY pns_first_* (one GET), untagged repeat makes no extra call', async () => {
  let f = fresh({ GHL_PIT_PNS: 'tok' }, ghlRoutes({ existingTags: ['pns2027-registered'], existingFields: [{ id: 'f_first_at', value: '2026-12-20T01:02:03.000Z' }] }));
  await post(handler, reg({ utm_source: 'meta', utm_medium: 'paid', utm_id: '120099', utm_content: 'PNS-140', page_url: 'https://preparednotscared.org/?utm_source=meta&utm_id=120099' }));
  assert.equal(f.calls.filter(c => c.method === 'GET' && /\/contacts\/c1$/.test(c.url)).length, 1);
  const put = f.calls.filter(c => c.method === 'PUT' && /\/contacts\/c1$/.test(c.url));
  assert.equal(put.length, 1);
  const val = id => (put[0].body.customFields.find(x => x.id === id) || {}).field_value;
  assert.equal(val('f_first_utm'), 'meta'); assert.equal(val('f_first_utm_id'), '120099'); assert.equal(val('f_first_content'), 'PNS-140');
  assert.equal(val('f_first_page'), 'https://preparednotscared.org/?utm_source=meta&utm_id=120099');
  assert.equal(val('f_first_at'), '2026-12-20T01:02:03.000Z', 'first registration time kept');
  const up = f.calls.find(c => c.url.endsWith('/contacts/upsert')).body.customFields;
  assert.equal(up.find(x => x.id === 'f_utm_id').field_value, '120099', 'utm_id on the latest set');
  f = fresh({ GHL_PIT_PNS: 'tok' }, ghlRoutes({ existingTags: ['pns2027-registered'] }));
  await post(handler, reg({ utm_source: '', page_url: 'https://preparednotscared.org/' }));
  assert.equal(f.calls.filter(c => c.method === 'GET' && /\/contacts\/c1$/.test(c.url)).length, 0, 'untagged repeat: no lookup');
  assert.equal(f.calls.filter(c => c.method === 'PUT').length, 0);
});

test('first-source fix: a contact that already has a first source is left alone; lookup failure never blocks the sign-up', async () => {
  let f = fresh({ GHL_PIT_PNS: 'tok' }, ghlRoutes({ existingTags: ['pns2027-registered'], existingFields: [{ id: 'f_first_utm_id', value: '1' }] }));
  await post(handler, reg({ utm_id: '2' }));
  assert.equal(f.calls.filter(c => c.method === 'PUT').length, 0);
  const routes = ghlRoutes({ existingTags: ['pns2027-registered'] }).filter(r => !(r[0][0] === 'GET' && String(r[0][1]).includes('[^/?]+$')));
  f = fresh({ GHL_PIT_PNS: 'tok' }, routes.concat([[['GET', /\/contacts\/c1$/], () => ({ status: 500, json: {} })]]));
  const res = await post(handler, reg({ utm_source: 'meta' }));
  assert.equal(res.statusCode, 200); assert.equal(res.body.ghl, 'ok');
});

// ManyChat (Dec 29): ?mcp_token= identifies the subscriber. head.js removes it before the page posts; the server
// also scrubs it from page_url, keeping every other parameter. The source itself comes from the page (manychat / dm).
test('mcp_token never reaches GHL: scrubbed from page_url, other parameters kept', async () => {
  const f = fresh({ GHL_PIT_PNS: 'tok' });
  await post(handler, reg({ utm_source: 'manychat', utm_medium: 'dm', page_url: 'https://preparednotscared.org/?mcp_token=abc.def-123&utm_source=manychat&utm_medium=dm' }));
  const up = f.calls.find(c => c.url.endsWith('/contacts/upsert')).body.customFields;
  assert.equal(up.find(x => x.id === 'f_page').field_value, 'https://preparednotscared.org/?utm_source=manychat&utm_medium=dm');
  assert.equal(up.find(x => x.id === 'f_utm').field_value, 'manychat');
  const f2 = fresh({ GHL_PIT_PNS: 'tok' });
  await post(handler, reg({ page_url: 'https://preparednotscared.org/?mcp_token=abc' }));
  assert.equal(f2.calls.find(c => c.url.endsWith('/contacts/upsert')).body.customFields.find(x => x.id === 'f_page').field_value, 'https://preparednotscared.org/');
  const f3 = fresh({ GHL_PIT_PNS: 'tok' });
  await post(handler, reg({ page_url: 'https://preparednotscared.org/?utm_source=x&mcp_token=abc#register' }));
  assert.equal(f3.calls.find(c => c.url.endsWith('/contacts/upsert')).body.customFields.find(x => x.id === 'f_page').field_value, 'https://preparednotscared.org/?utm_source=x#register');
});


// Two SMS boxes (Twilio error 1401, Dec 30; Viktor's plan). (a) events -> pns_sms_events_consent* + tag pns2027-sms-optin
// (unchanged, so the confirmation text / reminder workflows keep working). (b) offers -> pns_sms_offers_consent* + NEW
// tag pns2027-sms-offers, never the old one. The old pns_sms_consent* fields are never written. Nothing touches DND.
const OFFERS = { sms_offers_consent: true, sms_offers_consent_at: '2026-12-30T01:00:00Z', sms_offers_consent_version: 'sms_v4_offers', sms_offers_consent_text: 'Yes, text me offers. I agree…' };
const EVENTS = { sms_consent: true, sms_consent_at: '2026-12-30T01:00:00Z', sms_consent_version: 'sms_v4_events', sms_consent_text: 'Yes, text me event reminders. I agree…' };
async function combo(over) {
  const f = fresh({ GHL_PIT_PNS: 'tok' });
  const r = await post(handler, reg(Object.assign({ sms_consent: false }, over)));
  const up = f.calls.find(c => c.url.endsWith('/contacts/upsert')).body;
  const cf = Object.fromEntries(up.customFields.map(x => [x.id, x.field_value]));
  return { r, up, cf, tags: f.calls.find(c => /\/contacts\/c1\/tags$/.test(c.url)).body.tags, calls: f.calls };
}
test('SMS boxes, neither: sign-up ok, no consent field, no opt-in tag', async () => {
  const { r, cf, tags } = await combo({});
  assert.equal(r.body.ghl, 'ok');
  assert.ok(!Object.keys(cf).some(k => /^f_(sms|events|offers)/.test(k)), JSON.stringify(cf));
  assert.deepEqual(tags, ['pns2027', 'pns2027-registered']);
});
test('SMS boxes, (a) only: events fields + pns2027-sms-optin; no offers field or tag; old pns_sms_consent* untouched', async () => {
  const { cf, tags } = await combo(EVENTS);
  assert.equal(cf.f_events, 'true'); assert.equal(cf.f_events_v, 'sms_v4_events'); assert.equal(cf.f_events_at, '2026-12-30T01:00:00Z'); assert.ok(cf.f_events_text && cf.f_events_page);
  assert.equal(cf.f_offers, undefined); assert.equal(cf.f_sms, undefined); assert.equal(cf.f_sms_v, undefined);
  assert.deepEqual(tags, ['pns2027', 'pns2027-registered', 'pns2027-sms-optin']);
});
test('SMS boxes, (b) only: offers fields + pns2027-sms-offers only (no confirmation/reminder texts: no pns2027-sms-optin)', async () => {
  const { cf, tags } = await combo(OFFERS);
  assert.equal(cf.f_offers, 'true'); assert.equal(cf.f_offers_v, 'sms_v4_offers'); assert.equal(cf.f_offers_at, '2026-12-30T01:00:00Z'); assert.ok(cf.f_offers_text && cf.f_offers_page);
  assert.equal(cf.f_events, undefined); assert.equal(cf.f_sms, undefined);
  assert.deepEqual(tags, ['pns2027', 'pns2027-registered', 'pns2027-sms-offers']);
});
test('SMS boxes, both: both field sets, both tags, each with its own wording and version', async () => {
  const { cf, tags, up, calls } = await combo(Object.assign({}, EVENTS, OFFERS));
  assert.equal(cf.f_events, 'true'); assert.equal(cf.f_offers, 'true');
  assert.equal(cf.f_events_text, 'Yes, text me event reminders. I agree…'); assert.equal(cf.f_offers_text, 'Yes, text me offers. I agree…');
  assert.deepEqual(tags, ['pns2027', 'pns2027-registered', 'pns2027-sms-optin', 'pns2027-sms-offers']);
  assert.equal(up.dnd, undefined); assert.equal(up.dndSettings, undefined);
  assert.ok(!calls.some(c => /dnd/i.test(JSON.stringify(c.body || {}))), 'nothing touches DND');
});
test('SMS boxes: offers consent without a usable phone is recorded as not given; /confirmed second chance accepts offers alone', async () => {
  const { cf, tags } = await combo(Object.assign({}, OFFERS, { phone: '', phone_raw: '' }));
  assert.equal(cf.f_offers, undefined); assert.deepEqual(tags, ['pns2027', 'pns2027-registered']);
  const f = fresh({ GHL_PIT_PNS: 'tok' });
  const r = await post(handler, optin(Object.assign({ sms_consent: false }, OFFERS)));
  assert.equal(r.statusCode, 200);
  const cf2 = Object.fromEntries(f.calls.find(c => c.url.endsWith('/contacts/upsert')).body.customFields.map(x => [x.id, x.field_value]));
  assert.equal(cf2.f_offers, 'true'); assert.equal(cf2.f_events, undefined);
  assert.deepEqual(f.calls.find(c => c.url.endsWith('/tags')).body.tags, ['pns2027-sms-offers', 'pns2027-optin-thankyou']);
});


// Meta parity with live main (Charles, Dec 30): CompleteRegistration is sent for EVERY registration, new or repeat, in
// parallel with GHL, with the browser's event id. `new` is reported only. (tests/meta-parity.test.js compares with main.)
const META_ENV = { GHL_PIT_PNS: 'tok', META_DATASET_ID: '123', META_CAPI_TOKEN: 'sekret' };
test('Meta sent for new AND repeat sign-ups (as live main); response.new reports the contact state only', async () => {
  let f = fresh(META_ENV);
  let r = await post(handler, reg());
  assert.equal(r.body.new, true); assert.equal(r.body.meta, 'ok'); assert.ok(f.calls.some(c => /graph\.facebook\.com/.test(c.url)));
  f = fresh(META_ENV, ghlRoutes({ existingTags: ['pns2027', 'pns2027-registered'], isNew: false }));
  r = await post(handler, reg());
  assert.equal(r.body.new, false); assert.equal(r.body.meta, 'ok'); assert.equal(r.body.ghl, 'ok');
  const ev = f.calls.find(c => /graph\.facebook\.com/.test(c.url)).body.data[0];
  assert.equal(ev.event_name, 'CompleteRegistration'); assert.equal(ev.event_id, 'reg_abc');
  assert.deepEqual(f.calls.find(c => /\/contacts\/c1\/tags$/.test(c.url)).body.tags, ['pns2027', 'pns2027-registered']);
  // GHL failed: Meta still sent (as live), new unknown
  f = fresh(META_ENV, ghlRoutes({ upsertStatus: 500 }).concat([[['POST', /example\.test\/$/], () => ({ json: {} })]]));
  const restore = quiet(); r = await post(handler, reg()); restore();
  assert.equal(r.body.meta, 'ok'); assert.equal(r.body.ghl, 'failed'); assert.equal(r.body.new, undefined);
  // /sms: the page sends no event id -> no CAPI (and no pixel on that page)
  f = fresh(META_ENV);
  r = await post(handler, reg({ meta_event_id: '', page_url: 'https://preparednotscared.org/sms' }));
  assert.equal(r.body.meta, 'skipped'); assert.ok(!f.calls.some(c => /graph\.facebook\.com/.test(c.url)));
});
test('GHL failure on a sign-up: ghl failed, one register-alert row with a hash (never the email), response still 200', async () => {
  const routes = ghlRoutes({ upsertStatus: 500 }).concat([[['POST', /example\.test\/$/], () => ({ json: {} })]]);
  const f = fresh(Object.assign({ DEPLOY_PRIME_URL: 'https://example.test' }, META_ENV), routes);
  const restore = quiet();
  const r = await post(handler, reg());
  restore();
  assert.equal(r.statusCode, 200); assert.equal(r.body.ghl, 'failed'); assert.equal(r.body.new, undefined);
  const alert = f.calls.find(c => c.url === 'https://example.test/');
  assert.ok(alert, 'alert posted');
  const q = new URLSearchParams(alert.body);
  assert.equal(q.get('form-name'), 'register-alert'); assert.match(q.get('reason'), /^ghl: /); assert.equal(q.get('event'), 'registration');
  assert.match(q.get('email_hash'), /^[0-9a-f]{16}$/); assert.ok(!alert.body.includes('test@example.com'));
});
