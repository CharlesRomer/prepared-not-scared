// Pure helpers for the registration form, shared by the browser (window.PNSForm) and the unit tests (require).
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PNSForm = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  function clean(s) { return String(s == null ? '' : s).replace(/\s+/g, ' ').trim(); }

  // "Full name" -> first word + the rest. Any script, any punctuation; one word is fine (last name '').
  function splitName(full) {
    var f = clean(full);
    var i = f.indexOf(' ');
    return { full: f, first: i === -1 ? f : f.slice(0, i), last: i === -1 ? '' : f.slice(i + 1) };
  }

  // Best-effort E.164 when the phone widget hasn't loaded (slow connection / blocked CDN).
  // cc = the country we think the visitor is in (from the time zone). '' when we can't build one.
  var TRUNK0 = { gb: '44', ng: '234', gh: '233', au: '61', za: '27', ke: '254', ie: '353', nz: '64' };
  function fallbackE164(raw, cc) {
    raw = String(raw || '');
    var d = raw.replace(/\D/g, '');
    if (/^\s*(\+|00)/.test(raw)) {
      if (/^\s*00/.test(raw)) d = d.slice(2);
      return d.length >= 8 && d.length <= 15 && d[0] !== '0' ? { e164: '+' + d, cc: '' } : { e164: '', cc: '' };
    }
    if (cc === 'us' || cc === 'ca' || cc === 'pr') {
      if (d.length === 10) return { e164: '+1' + d, cc: cc };
      if (d.length === 11 && d[0] === '1') return { e164: '+' + d, cc: cc };
    }
    if (TRUNK0[cc] && d[0] === '0' && d.length >= 9 && d.length <= 12) return { e164: '+' + TRUNK0[cc] + d.slice(1), cc: cc };
    return { e164: '', cc: '' };
  }

  var SMS_COUNTRIES = ['us', 'pr', 'vi', 'gu', 'as', 'mp'];
  // Which consent box(es) to show: SMS for the US (+ territories), WhatsApp elsewhere, both when unknown.
  function consentMode(cc) { return !cc ? 'both' : (SMS_COUNTRIES.indexOf(cc) !== -1 ? 'sms' : 'whatsapp'); }

  return { clean: clean, splitName: splitName, fallbackE164: fallbackE164, consentMode: consentMode, SMS_COUNTRIES: SMS_COUNTRIES };
});
