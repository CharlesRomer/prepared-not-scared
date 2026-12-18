const test = require('node:test');
const assert = require('node:assert/strict');
const { mockFetch, ghlRoutes, reg, post } = require('./helpers');

const ENV_KEYS = ['GHL_PIT', 'GHL_PIT_PNS', 'GHL_LOCATION_ID', 'SEND_CONFIRMATION_EMAIL', 'META_DATASET_ID', 'META_CAPI_TOKEN', 'META_TEST_EVENT_CODE', 'CDR_SYNC_ENABLED', 'GHL_PIT_CDR', 'GHL_CDR_LOCATION_ID'];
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
  const r = await post(handler, reg({ sms_consent: true, sms_consent_at: '2026-12-15T10:00:00Z', sms_consent_version: 'sms_v3', sms_consent_text: 'Yes, text me. I agree…' }));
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
    { id: 'f_sms', field_value: 'true' },
    { id: 'f_sms_page', field_value: 'https://preparednotscared.org/?utm_source=meta' }, // the page the consent was given on
    { id: 'f_sms_v', field_value: 'sms_v3' },
    { id: 'f_utm', field_value: 'meta' },
    { id: 'f_utm_campaign', field_value: '' }, // ad set is written whole: missing ones blanked
    { id: 'f_utm_content', field_value: '' },
  ]);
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
  const f = fresh({ META_DATASET_ID: '123', META_CAPI_TOKEN: 'sekret', META_TEST_EVENT_CODE: 'TEST1' });
  const restore = quiet();
  const r = await post(handler, reg({ fbp: 'fb.1.1.2', fbc: 'fb.1.1.abc' }));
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

test('CDR sync: runs for sms_v4 + flag + token, in the CDR location, only the opt-in tag, no email', async () => {
  const f = fresh({ CDR_SYNC_ENABLED: '1', GHL_PIT_CDR: 'cdr', SEND_CONFIRMATION_EMAIL: '1' }, ghlRoutes({ prefix: '' }));
  const r = await post(handler, reg({ sms_consent: true, sms_consent_at: '2026-12-15T10:00:00Z', sms_consent_version: 'sms_v4', sms_consent_text: 'CDR wording' }));
  assert.equal(r.body.cdr, 'ok');
  assert.equal(r.body.ghl, 'skipped'); // no PNS token in this test
  const up = f.calls.find(c => c.url.endsWith('/contacts/upsert'));
  assert.equal(up.headers.Authorization, 'Bearer cdr');
  assert.equal(up.body.locationId, 'DFP2ZxMAUJBlGkoQlwyI');
  assert.equal(up.body.phone, '+15550100101');
  const ids = up.body.customFields.map(x => x.id).sort();
  assert.deepEqual(ids, ['f_page', 'f_sms', 'f_sms_v']); // consent + landing page; no UTMs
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
  assert.deepEqual(put[0].body.customFields.map(x => x.id).sort(), ['f_first_at', 'f_first_content']);
  assert.equal(put[0].body.customFields.find(x => x.id === 'f_first_content').field_value, 'ad_123');
});

test('ad attribution: a repeat sign-up (already tagged) never overwrites pns_first_*', async () => {
  const f = fresh({ GHL_PIT_PNS: 'tok' }, ghlRoutes({ existingTags: ['pns2027', 'pns2027-registered'] }));
  await post(handler, reg({ utm_content: 'ad_999' }));
  assert.equal(f.calls.filter(c => c.method === 'PUT').length, 0);
  const up = f.calls.find(c => c.url.endsWith('/contacts/upsert'));
  assert.ok(up.body.customFields.some(x => x.id === 'f_utm_content' && x.field_value === 'ad_999'), 'latest ad still updated');
});

// ---- Readiness Score (event score_completed) ----
const score = (over = {}) => Object.assign({
  event: 'score_completed', email: 'Score@Example.com', first_name: '', score_version: 'rs_v1_pack20', score_band: 'partway',
  score_start_area: 'water', score_areas: 'plan:good;water:start;power:next;food:next',
  score_answers: 'w1a=2;w1b=0;w2a=1', home_type: 'house', adults: '2', children: '4_plus',
  household_ticks: 'baby,pet', prep_budget: '100_500', score_at: '2026-12-18T10:00:00.000Z', internal: false,
}, over);

test('score: PNS upsert with score fields + tags only; no email, no Meta, no CDR, no first-ad write; name optional', async () => {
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
  const cf = Object.fromEntries(ups[0].body.customFields.map(x => [x.id, x.field_value]));
  assert.equal(cf.f_band, 'partway');
  assert.equal(cf.f_answers, 'w1a=2;w1b=0;w2a=1');
  assert.equal(cf.f_home, 'house');
  assert.equal(cf.f_adults, '2');
  assert.equal(cf.f_children, '4_plus');
  assert.equal(cf.f_ticks, 'baby,pet');
  assert.equal(cf.f_utm, undefined, 'no registration fields');
  const tags = f.calls.filter(c => /\/tags$/.test(c.url)).map(c => c.body.tags);
  assert.deepEqual(tags, [['pns2027-score-done', 'pns2027-score-partway', 'pns2027-start-water']]);
  assert.equal(f.calls.filter(c => c.url.endsWith('/conversations/messages')).length, 0, 'no email');
  assert.equal(f.calls.filter(c => /graph\.facebook\.com/.test(c.url)).length, 0, 'no CAPI');
  assert.equal(f.calls.filter(c => c.method === 'PUT').length, 0, 'no pns_first_* write');
});

test('score: first name written when given; band tag uses hyphens; internal tag', async () => {
  const f = fresh({ GHL_PIT_PNS: 'tok' });
  await post(handler, score({ first_name: 'Angela', score_band: 'well_on_way', score_start_area: 'food', internal: true }));
  assert.equal(f.calls.find(c => c.url.endsWith('/contacts/upsert')).body.firstName, 'Angela');
  assert.deepEqual(f.calls.find(c => /\/tags$/.test(c.url)).body.tags, ['pns2027-score-done', 'pns2027-score-well-on-way', 'pns2027-start-food', 'pns2027-internal']);
});

test('score: unknown band or area -> 400; bad email -> 400; honeypot -> 200 and nothing sent; no env -> skipped', async () => {
  let f = fresh({ GHL_PIT_PNS: 'tok' });
  assert.equal((await post(handler, score({ score_band: 'hacker' }))).statusCode, 400);
  assert.equal((await post(handler, score({ score_start_area: 'faith' }))).statusCode, 400);
  assert.equal((await post(handler, score({ score_start_area: 'money' }))).statusCode, 400, 'old rs_v1 area');
  assert.equal((await post(handler, score({ email: 'nope' }))).statusCode, 400);
  const hp = await post(handler, score({ company: 'bot' }));
  assert.deepEqual(hp.body, { ok: true });
  assert.equal(f.calls.length, 0);
  f = fresh();
  const r = await post(handler, score());
  assert.deepEqual(r.body, { ok: true, ghl: 'skipped', meta: 'skipped', cdr: 'skipped' });
  assert.equal(f.calls.length, 0);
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
  assert.deepEqual(cf, { f_sms: 'true', f_sms_v: 'sms_v3', f_sms_page: 'https://preparednotscared.org/confirmed' });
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
  await post(handler, reg({ sms_consent: true, sms_consent_at: '2026-12-18T10:00:00Z', sms_consent_version: 'sms_v3', sms_consent_text: 'Yes, text me.' }));
  const cf = Object.fromEntries(f.calls.find(c => c.url.endsWith('/contacts/upsert')).body.customFields.map(x => [x.id, x.field_value]));
  assert.equal(cf.f_sms_page, 'https://preparednotscared.org/?utm_source=meta');
  assert.equal(cf.f_wa_page, undefined);
});
