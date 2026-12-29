/* Registration / SMS opt-in form (preparednotscared.org and /sms).
 *
 * Rules (Viktor's draft v1, Part 1.1):
 * - Both boxes unchecked by default and never required. Registration works with both empty.
 * - SMS box for US numbers, WhatsApp box for non-US numbers, both when the country can't be detected.
 * - Store with each registration: sms_consent / whatsapp_consent (true/false), consent timestamp, page URL,
 *   the exact checkbox text and its version (sms_v3 / whatsapp_v2). Netlify Forms records the IP itself.
 *
 * Dec 30 (PM/Viktor): a /sms sign-up goes to the SAME register function as the home form (GHL contact, tags, consent
 * fields, confirmation email, Meta skipped when internal), plus the Netlify Forms backup (form name "registration").
 * Before that, /sms wrote to Netlify Forms only (2 live submissions never reached GHL; PM has the details).
 */
(function () {
  'use strict';
  var form = document.getElementById('reg-form');
  if (!form) return;

  var CONSENT_VERSION = { sms: 'sms_v4_events', sms_offers: 'sms_v4_offers', whatsapp: 'whatsapp_v2' }; // two SMS boxes since Dec 30 (Twilio 1401)
  // Countries that get the SMS box: the US and US territories on +1. Everything else (incl. Canada) gets WhatsApp,
  // because the A2P campaign says texts go to US numbers only.
  var SMS_COUNTRIES = ['us', 'pr', 'vi', 'gu', 'as', 'mp'];

  var $ = function (sel) { return form.querySelector(sel); };
  var phoneEl = $('#f-phone');
  var boxes = {
    sms: { wrap: $('[data-channel="sms"]'), input: $('#f-sms') },
    sms_offers: { wrap: $('[data-channel="sms_offers"]'), input: $('#f-sms-offers') },
    whatsapp: { wrap: $('[data-channel="whatsapp"]'), input: $('#f-whatsapp') },
  };
  var errEl = $('.form-error');

  var tz = '';
  try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch (e) {}

  // Best guess of the visitor's country from the device time zone. '' = can't tell.
  var tzCountry = (function () {
    var map = {
      'America/Toronto': 'ca', 'America/Vancouver': 'ca', 'America/Edmonton': 'ca', 'America/Winnipeg': 'ca', 'America/Halifax': 'ca', 'America/St_Johns': 'ca', 'America/Regina': 'ca',
      'America/Puerto_Rico': 'pr', 'Pacific/Honolulu': 'us', 'America/Anchorage': 'us', 'America/Juneau': 'us', 'America/Adak': 'us', 'America/Boise': 'us', 'America/Detroit': 'us', 'America/Phoenix': 'us',
      'America/New_York': 'us', 'America/Chicago': 'us', 'America/Denver': 'us', 'America/Los_Angeles': 'us', 'America/Menominee': 'us', 'America/Sitka': 'us', 'America/Nome': 'us', 'America/Yakutat': 'us', 'America/Metlakatla': 'us',
      'Europe/London': 'gb', 'Europe/Dublin': 'ie', 'Europe/Berlin': 'de', 'Europe/Paris': 'fr', 'Europe/Amsterdam': 'nl', 'Europe/Madrid': 'es', 'Europe/Rome': 'it', 'Europe/Zurich': 'ch', 'Europe/Stockholm': 'se', 'Europe/Oslo': 'no', 'Europe/Warsaw': 'pl', 'Europe/Kiev': 'ua', 'Europe/Kyiv': 'ua',
      'Africa/Lagos': 'ng', 'Africa/Accra': 'gh', 'Africa/Johannesburg': 'za', 'Africa/Nairobi': 'ke', 'Africa/Kampala': 'ug', 'Africa/Harare': 'zw', 'Africa/Lusaka': 'zm', 'Africa/Gaborone': 'bw', 'Africa/Windhoek': 'na', 'Africa/Cairo': 'eg',
      'Australia/Sydney': 'au', 'Australia/Melbourne': 'au', 'Australia/Brisbane': 'au', 'Australia/Perth': 'au', 'Australia/Adelaide': 'au', 'Pacific/Auckland': 'nz',
      'Asia/Dubai': 'ae', 'Asia/Jerusalem': 'il', 'Asia/Singapore': 'sg', 'Asia/Manila': 'ph', 'Asia/Kolkata': 'in', 'Asia/Hong_Kong': 'hk', 'Asia/Tokyo': 'jp', 'Asia/Seoul': 'kr',
      'America/Jamaica': 'jm', 'America/Mexico_City': 'mx', 'America/Sao_Paulo': 'br',
    };
    if (map[tz]) return map[tz];
    if (/^US\//.test(tz) || /^America\/(Indiana|Kentucky|North_Dakota)\//.test(tz)) return 'us';
    return '';
  })();

  // Which consent box(es) to show: 'sms', 'whatsapp' or 'both'.
  var countryKnown = !!tzCountry;
  var mode = 'both';
  function setMode(next) {
    mode = next;
    ['sms', 'sms_offers', 'whatsapp'].forEach(function (ch) {
      var show = mode === 'both' || mode === (ch === 'sms_offers' ? 'sms' : ch);
      boxes[ch].wrap.hidden = !show;
      if (!show) boxes[ch].input.checked = false; // never submit consent from a box the visitor can't see
    });
  }
  function modeFor(cc) {
    if (!cc) return 'both';
    return SMS_COUNTRIES.indexOf(cc) !== -1 ? 'sms' : 'whatsapp';
  }
  setMode(modeFor(tzCountry));

  // Phone widget (flag + dial code). Loaded after the form works, so a slow CDN never blocks registration.
  var iti = null;
  function selectedCountry() {
    try { return ((iti && iti.getSelectedCountry()) || {}).iso2 || ''; } catch (e) { return ''; }
  }
  function initIti() {
    if (iti || !phoneEl || !window.intlTelInput) return;
    var ready = false;
    iti = window.intlTelInput(phoneEl, {
      initialCountryLookup: function () {
        return Promise.race([
          fetch('/.netlify/functions/geo', { cache: 'no-store' })
            .then(function (r) { return r.ok ? r.json() : {}; })
            .then(function (j) { return j.country || ''; })
            .catch(function () { return ''; }),
          new Promise(function (res) { setTimeout(function () { res(''); }, 1500); }), // never wait longer than 1.5 s
        ]).then(function (geo) {
          var cc = geo || tzCountry;
          countryKnown = !!cc;
          return cc || 'us'; // the widget needs some flag; the boxes stay 'both' when we couldn't detect the country
        });
      },
      countryOrder: ['us', 'gb', 'ng', 'ca', 'au', 'za', 'gh', 'ke'],
      separateDialCode: false, // typing "+" must not open the country search (OOK lesson: it swallowed +44 numbers)
      countrySearch: true,
      formatAsYouType: true,
      strictMode: false, // lenient: never stop people typing their number
    });
    phoneEl.addEventListener('countrychange', function () {
      if (ready) countryKnown = true; // the visitor picked a flag or typed a +code
      setMode(countryKnown ? modeFor(selectedCountry()) : 'both');
    });
    var done = function () { ready = true; setMode(countryKnown ? modeFor(selectedCountry()) : 'both'); };
    if (iti.promise && iti.promise.then) iti.promise.then(done, done); else done();
  }
  if (phoneEl) {
    var sc = document.createElement('script');
    sc.src = 'https://cdn.jsdelivr.net/npm/intl-tel-input@29.5.12/dist/js/intlTelInputWithUtils.min.js';
    sc.async = true;
    sc.onload = initIti;
    document.head.appendChild(sc);
  }

  function clean(s) { return String(s || '').replace(/\s+/g, ' ').trim(); }
  function consentText(ch) {
    var label = boxes[ch].wrap.querySelector('label');
    return clean(label ? label.textContent : '');
  }

  // Best-effort E.164 when the widget hasn't loaded (slow connection / blocked CDN).
  function fallbackE164(raw) {
    var d = raw.replace(/\D/g, '');
    if (/^\s*\+/.test(raw) && d.length >= 8 && d.length <= 15) return { e164: '+' + d, cc: '' };
    var cc = tzCountry;
    if ((cc === 'us' || cc === 'ca' || cc === 'pr') && d.length === 10) return { e164: '+1' + d, cc: cc };
    if ((cc === 'us' || cc === 'ca' || cc === 'pr') && d.length === 11 && d[0] === '1') return { e164: '+' + d, cc: cc };
    if (cc === 'gb' && d.length === 11 && d[0] === '0') return { e164: '+44' + d.slice(1), cc: cc };
    if (cc === 'ng' && d.length === 11 && d[0] === '0') return { e164: '+234' + d.slice(1), cc: cc };
    return { e164: '', cc: '' };
  }

  var submitting = false;
  form.addEventListener('submit', function (e) {
    e.preventDefault();
    if (submitting) return;
    errEl.textContent = '';

    var first = clean(form.first_name.value);
    var email = clean(form.email.value).toLowerCase();
    var phoneRaw = clean(phoneEl ? phoneEl.value : '');
    var digits = phoneRaw.replace(/\D/g, '');
    var smsYes = !boxes.sms.wrap.hidden && boxes.sms.input.checked;
    var offersYes = !boxes.sms_offers.wrap.hidden && boxes.sms_offers.input.checked;
    var waYes = !boxes.whatsapp.wrap.hidden && boxes.whatsapp.input.checked;

    if (!first || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      errEl.textContent = 'Please add your first name and a valid email.';
      (first ? form.email : form.first_name).focus();
      return;
    }
    if (digits.length > 0 && digits.length < 7) {
      errEl.textContent = 'That mobile number looks too short. Please check it.';
      phoneEl.focus();
      return;
    }
    if ((smsYes || offersYes || waYes) && digits.length === 0) {
      errEl.textContent = 'Please add your mobile number to get messages, or untick the box.';
      phoneEl.focus();
      return;
    }

    var e164 = '', country = '';
    if (digits.length) {
      if (iti) {
        try { if (iti.isValidNumber()) e164 = iti.getNumber(); } catch (x) {}
        country = selectedCountry();
      } else {
        var fb = fallbackE164(phoneRaw);
        e164 = fb.e164; country = fb.cc;
      }
    }

    var now = new Date().toISOString();
    var qs = new URLSearchParams(location.search);
    var data = new FormData(form);
    var set = function (k, v) { data.set(k, v == null ? '' : String(v)); };
    set('first_name', first);
    set('email', email);
    set('phone', phoneRaw);
    set('phone_e164', e164);
    set('phone_country', country);
    set('sms_consent', smsYes ? 'true' : 'false');
    set('sms_consent_at', smsYes ? now : '');
    set('sms_consent_version', smsYes ? CONSENT_VERSION.sms : '');
    set('sms_consent_text', smsYes ? consentText('sms') : '');
    set('sms_offers_consent', offersYes ? 'true' : 'false');
    set('sms_offers_consent_at', offersYes ? now : '');
    set('sms_offers_consent_version', offersYes ? CONSENT_VERSION.sms_offers : '');
    set('sms_offers_consent_text', offersYes ? consentText('sms_offers') : '');
    set('whatsapp_consent', waYes ? 'true' : 'false');
    set('whatsapp_consent_at', waYes ? now : '');
    set('whatsapp_consent_version', waYes ? CONSENT_VERSION.whatsapp : '');
    set('whatsapp_consent_text', waYes ? consentText('whatsapp') : '');
    set('consent_boxes_shown', mode);
    set('page_url', location.href);
    set('timezone', tz);
    set('submitted_at', now);
    ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'fbclid'].forEach(function (k) { set(k, qs.get(k) || ''); });

    var btn = form.querySelector('button[type="submit"]');
    submitting = true;
    btn.disabled = true;
    btn.textContent = 'Saving…';

    // Team browsers (?internal=1, remembered like head.js does): the server skips Meta and tags pns2027-internal.
    var internal = false;
    try {
      if (qs.get('internal') === '1') localStorage.setItem('pns_internal', '1');
      if (qs.get('internal') === '0') localStorage.removeItem('pns_internal');
      internal = localStorage.getItem('pns_internal') === '1';
    } catch (x) { internal = qs.get('internal') === '1'; }
    var cookie = function (n) { var m = document.cookie.match('(?:^|; )' + n + '=([^;]*)'); return m ? decodeURIComponent(m[1]) : ''; };
    var attr = {}; (window.PNSForm ? window.PNSForm.ATTR_KEYS : []).forEach(function (k) { attr[k] = qs.get(k) || ''; });
    var usable = e164 ? { sms: smsYes, sms_offers: offersYes, whatsapp: waYes } : {}; // no usable number -> no messaging consent
    var json = window.PNSForm.registerPayload({
      first_name: first, last_name: '', email: email, phone_raw: phoneRaw, phone: e164, phone_country: country,
      consents: usable, versions: CONSENT_VERSION, texts: { sms: consentText('sms'), sms_offers: consentText('sms_offers'), whatsapp: consentText('whatsapp') },
      mode: mode, page_url: location.href, timezone: tz, now: now, internal: internal, company: form.pns_hp ? form.pns_hp.value : '',
      fbp: cookie('_fbp'), fbc: cookie('_fbc'), fbclid: attr.fbclid, attr: attr,
    });
    var backup = fetch('/', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(data).toString() })
      .then(function (r) { return r.ok; }).catch(function () { return false; });
    var server = fetch('/.netlify/functions/register', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(json) })
      .then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; });
    Promise.all([backup, server]).then(function (res) {
      var savedBackup = res[0], s = res[1];
      if (!savedBackup && !(s && s.ok && s.ghl === 'ok')) throw new Error('not saved');
      var ok = document.getElementById('reg-success');
      var nameEl = ok.querySelector('[data-fill="first-name"]');
      if (nameEl) nameEl.textContent = ', ' + first;
      form.hidden = true;
      ok.hidden = false;
      ok.focus();
    }).catch(function () {
      submitting = false;
      btn.disabled = false;
      btn.textContent = 'Register';
      errEl.textContent = "We couldn't save your registration. Please try again.";
    });
  });
})();
