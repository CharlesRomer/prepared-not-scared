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

  // What the register function receives for a sign-up (same keys as the home form in funnel.js, so /sms behaves exactly
  // like a home-form registration: contact, tags, confirmation email, Meta skipped when internal). o = already-cleaned values.
  var ATTR = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'utm_id', 'fbclid', 'ad_id', 'adset_id', 'placement'];
  function registerPayload(o) {
    var now = o.now || new Date().toISOString();
    var c = function (ch) { var yes = !!(o.consents && o.consents[ch]); var out = {}; out[ch + '_consent'] = yes; out[ch + '_consent_at'] = yes ? now : ''; out[ch + '_consent_version'] = yes ? (o.versions[ch] || '') : ''; out[ch + '_consent_text'] = yes ? (o.texts[ch] || '') : ''; return out; };
    var d = {
      first_name: o.first_name || '', last_name: o.last_name || '', full_name: o.full_name || ((o.first_name || '') + (o.last_name ? ' ' + o.last_name : '')), email: o.email || '',
      phone_raw: o.phone_raw || '', phone: o.phone || '', phone_country: o.phone_country || '',
    };
    ['sms', 'sms_offers', 'whatsapp'].forEach(function (ch) { Object.assign(d, c(ch)); });
    d.consent_boxes_shown = o.mode || '';
    d.page_url = o.page_url || ''; d.timezone = o.timezone || ''; d.registered_at = now;
    d.hero_variant = o.hero_variant || '';
    d.meta_event_id = o.meta_event_id || ('reg_' + now.replace(/\D/g, '') + '_' + Math.random().toString(36).slice(2));
    d.fbp = o.fbp || ''; d.fbc = o.fbc || (o.fbclid ? 'fb.1.' + Date.now() + '.' + o.fbclid : '');
    d.internal = !!o.internal;
    d.company = o.company || '';
    ATTR.forEach(function (k) { d[k] = (o.attr && o.attr[k]) || ''; });
    return d;
  }

  return { clean: clean, splitName: splitName, fallbackE164: fallbackE164, consentMode: consentMode, SMS_COUNTRIES: SMS_COUNTRIES, registerPayload: registerPayload, ATTR_KEYS: ATTR };
});
