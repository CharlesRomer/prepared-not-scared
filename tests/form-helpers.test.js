const test = require('node:test');
const assert = require('node:assert/strict');
const F = require('../site/funnel/form-helpers.js');

test('names: any script, one word is fine, spaces trimmed', () => {
  assert.deepEqual(F.splitName('Adébáyọ̀ Ọláòlúwa'), { full: 'Adébáyọ̀ Ọláòlúwa', first: 'Adébáyọ̀', last: 'Ọláòlúwa' });
  assert.deepEqual(F.splitName('Chiamaka'), { full: 'Chiamaka', first: 'Chiamaka', last: '' });
  assert.deepEqual(F.splitName("Mary-Jane O'Brien"), { full: "Mary-Jane O'Brien", first: 'Mary-Jane', last: "O'Brien" });
  assert.deepEqual(F.splitName('Nnamdi Okonkwo-Eze'), { full: 'Nnamdi Okonkwo-Eze', first: 'Nnamdi', last: 'Okonkwo-Eze' });
  assert.deepEqual(F.splitName('   Angela    Mae   Smith  '), { full: 'Angela Mae Smith', first: 'Angela', last: 'Mae Smith' });
  assert.deepEqual(F.splitName('   '), { full: '', first: '', last: '' });
});

test('fallback E.164 (phone widget not loaded)', () => {
  assert.equal(F.fallbackE164('0803 123 4567', 'ng').e164, '+2348031234567');
  assert.equal(F.fallbackE164('+234 803 123 4567', 'us').e164, '+2348031234567');
  assert.equal(F.fallbackE164('07700 900123', 'gb').e164, '+447700900123');
  assert.equal(F.fallbackE164('024 123 4567', 'gh').e164, '+233241234567');
  assert.equal(F.fallbackE164('(512) 555-0142', 'us').e164, '+15125550142');
  assert.equal(F.fallbackE164('1 512 555 0142', 'us').e164, '+15125550142');
  assert.equal(F.fallbackE164('00 44 7700 900123', '').e164, '+447700900123');
  assert.equal(F.fallbackE164('0803 123 4567', '').e164, '', 'unknown country: no guess');
  assert.equal(F.fallbackE164('12345', 'us').e164, '');
});

test('consent box: SMS for US, WhatsApp elsewhere, both when unknown', () => {
  assert.equal(F.consentMode('us'), 'sms');
  assert.equal(F.consentMode('pr'), 'sms');
  assert.equal(F.consentMode('ng'), 'whatsapp');
  assert.equal(F.consentMode('gb'), 'whatsapp');
  assert.equal(F.consentMode('ca'), 'whatsapp');
  assert.equal(F.consentMode(''), 'both');
});


// /sms (Dec 30): the same register payload as the home form, so the server treats it as a normal registration.
const FUNNEL = require('fs').readFileSync(__dirname + '/../site/funnel/funnel.js', 'utf8');
test('registerPayload: same keys as the home form in funnel.js; consents only with a usable number; internal flag', () => {
  const p = F.registerPayload({ first_name: 'Ann', email: 'a@b.co', phone_raw: '201 555 0100', phone: '+12015550100', phone_country: 'us',
    consents: { sms_offers: true }, versions: { sms: 'sms_v4_events', sms_offers: 'sms_v4_offers', whatsapp: 'whatsapp_v2' }, texts: { sms: 'A', sms_offers: 'B', whatsapp: 'W' },
    mode: 'sms', page_url: 'https://preparednotscared.org/sms?internal=1', timezone: 'America/Chicago', now: '2026-12-30T01:00:00.000Z', internal: true, attr: { utm_source: 'test' } });
  // every key the home form posts (the data object in funnel.js) is present
  const block = FUNNEL.slice(FUNNEL.indexOf('var data = {', FUNNEL.indexOf("form.addEventListener('submit'")), FUNNEL.indexOf('ATTR_KEYS.forEach(function (k) { data[k]'));
  const homeKeys = Array.from(block.matchAll(/(?:^|[{,]\s*)([a-z_]+): /gm)).map(m => m[1]).filter(k => k !== 'var');
  assert.ok(homeKeys.length > 25, 'home keys found: ' + homeKeys.length);
  for (const k of homeKeys) assert.ok(k in p, 'missing ' + k);
  for (const k of F.ATTR_KEYS) assert.ok(k in p, 'missing attr ' + k);
  assert.equal(p.sms_offers_consent, true); assert.equal(p.sms_offers_consent_version, 'sms_v4_offers'); assert.equal(p.sms_offers_consent_text, 'B'); assert.equal(p.sms_offers_consent_at, '2026-12-30T01:00:00.000Z');
  assert.equal(p.sms_consent, false); assert.equal(p.sms_consent_version, ''); assert.equal(p.whatsapp_consent, false);
  assert.equal(p.internal, true); assert.equal(p.full_name, 'Ann'); assert.equal(p.registered_at, '2026-12-30T01:00:00.000Z'); assert.match(p.meta_event_id, /^reg_/);
  assert.equal(p.utm_source, 'test'); assert.equal(p.consent_boxes_shown, 'sms');
  const noPhone = F.registerPayload({ first_name: 'Ann', email: 'a@b.co', consents: {}, versions: {}, texts: {} });
  assert.equal(noPhone.sms_offers_consent, false); assert.equal(noPhone.internal, false);
});

test('/sms script posts the register payload AND the Netlify Forms backup; helpers loaded on the page', () => {
  const js = require('fs').readFileSync(__dirname + '/../site/assets/form.js', 'utf8');
  assert.match(js, /window\.PNSForm\.registerPayload\(/);
  assert.match(js, /fetch\('\/\.netlify\/functions\/register', \{ method: 'POST'/);
  assert.match(js, /fetch\('\/', \{ method: 'POST', headers: \{ 'Content-Type': 'application\/x-www-form-urlencoded' \}/);
  assert.match(js, /if \(!savedBackup && !\(s && s\.ok && s\.ghl === 'ok'\)\) throw/);
  const html = require('fs').readFileSync(__dirname + '/../site/sms.html', 'utf8');
  assert.ok(html.indexOf('<script src="/funnel/form-helpers.js">') < html.indexOf('<script src="/assets/form.js">'), 'helpers load before form.js');
});
