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
