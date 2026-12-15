/* Prepared, Not Scared 2027: funnel behaviour for / (registration), /confirmed (thank-you) and /live.
 * Needs /funnel/config.js, /funnel/head.js (in <head>) and /funnel/calendar.js (before this file).
 *
 * Registration submit:
 *   1) POST JSON to /.netlify/functions/register (GHL contact + tags + confirmation email, Meta CAPI)
 *   2) at the same time, a Netlify Forms backup copy (form "funnel-registration")
 *   Saved = the backup worked, or the function stored it in GHL. Then the Meta pixel CompleteRegistration
 *   (same event ID as the server copy, so Meta counts it once), 350 ms, and on to /vip (when config.vipLive)
 *   or /confirmed with {first_name, email, sms} in the #fragment (never in the query string).
 */
(function () {
  'use strict';
  var C = window.PNS_CONFIG || {};
  var Cal = window.PNSCal;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var page = document.body.getAttribute('data-page');
  var cal = Cal && C.sessions ? Cal.build(C) : null;

  function clean(s) { return String(s || '').replace(/\s+/g, ' ').trim(); }
  function b64url(str) { return btoa(unescape(encodeURIComponent(str))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
  function unb64url(s) { return decodeURIComponent(escape(atob(s.replace(/-/g, '+').replace(/_/g, '/')))); }

  // ---- Ad attribution. Ads are judged on buyers, so every sign-up and checkout carries the ad it came from.
  // The last ad click (utm_* / fbclid in the URL) is remembered for 45 days on this device (through cart close), so someone who
  // clicks an ad, leaves, and comes back by typing the address still counts for that ad.
  var ATTR_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'fbclid'];
  var attr = (function () {
    var qs = new URLSearchParams(location.search), now = Date.now(), fromUrl = {}, any = false;
    ATTR_KEYS.forEach(function (k) { var v = qs.get(k); if (v) { fromUrl[k] = String(v).slice(0, 300); any = true; } });
    if (any) {
      fromUrl.at = now;
      try { localStorage.setItem('pns_attr', JSON.stringify(fromUrl)); } catch (e) {}
      return fromUrl;
    }
    try { var s = JSON.parse(localStorage.getItem('pns_attr') || 'null'); if (s && s.at && now - s.at < 45 * 864e5) return s; } catch (e) {}
    return {};
  })();
  // Any checkout link (VIP, /live buy button, later the Prepare Pack): email prefill + the ad's UTMs.
  // Whop may ignore the UTMs on a hosted link; the purchase email always matches the GHL contact that holds them.
  function checkoutUrl(base, email) {
    if (!base) return '';
    var u;
    try { u = new URL(base, location.href); } catch (e) { return base; }
    if (C.emailParam && email) u.searchParams.set(C.emailParam, email);
    ATTR_KEYS.forEach(function (k) { if (k !== 'fbclid' && attr[k] && !u.searchParams.has(k)) u.searchParams.set(k, attr[k]); });
    return u.toString();
  }

  // ---- Registrant handoff between pages: #r= fragment, then sessionStorage, then localStorage (45 days, through cart close, so /live can prefill the checkout email) ----
  function saveReg(r) {
    var v = JSON.stringify(r);
    try { sessionStorage.setItem('pns_reg', v); } catch (e) {}
    try { localStorage.setItem('pns_reg', v); } catch (e) {}
  }
  function readReg() {
    var r = {};
    var m = location.hash.match(/(?:^#|&)r=([A-Za-z0-9_-]+)/);
    if (m) { try { r = JSON.parse(unb64url(m[1])); } catch (e) { r = {}; } }
    if (!r.email) { try { r = JSON.parse(sessionStorage.getItem('pns_reg') || '{}'); } catch (e) { r = {}; } }
    if (!r.email) { try { var l = JSON.parse(localStorage.getItem('pns_reg') || '{}'); if (l.at && Date.now() - l.at < 45 * 864e5) r = l; } catch (e) {} }
    r = { first_name: clean(r.first_name), email: clean(r.email).toLowerCase(), sms: r.sms === true, at: r.at || Date.now() };
    if (r.email) saveReg(r);
    if (m) { try { history.replaceState(null, '', location.pathname + location.search); } catch (e) {} } // strip the fragment
    return r;
  }

  // ---- Shared: video embeds, calendar links ----
  function wistia(box, id) {
    if (!box || !id) return;
    box.innerHTML = '<iframe src="https://fast.wistia.net/embed/iframe/' + encodeURIComponent(id) + '?playerColor=1f4d3a" title="Video" allow="autoplay; fullscreen" allowfullscreen loading="eager"></iframe>';
  }
  function fillCalendar(root, vip) {
    if (!cal) return;
    $$('[data-cal="google"]', root).forEach(function (a) { a.href = cal.google; a.target = '_blank'; a.rel = 'noopener'; });
    $$('[data-cal="google-vip"]', root).forEach(function (a) { a.href = cal.googleVip; a.target = '_blank'; a.rel = 'noopener'; });
    $$('[data-cal="ics"]', root).forEach(function (a) { a.href = vip ? cal.icsVipPath : cal.icsPath; });
  }

  if (page === 'register') initRegister();
  else if (page === 'confirmed') initConfirmed();
  else if (page === 'live') initLive();
  else if (page === 'vip') initVip();

  // =====================================================================
  // Registration page
  // =====================================================================
  function initRegister() {
    wistia($('#reg-vsl'), C.regVslWistiaId);
    if (C.showOfferFaq) $$('[data-offer-faq]').forEach(function (el) { el.hidden = false; });

    // "Save my free seat" buttons: focus Full name INSIDE the tap (iPhone Safari and the Facebook/Instagram in-app
    // browsers only open the keyboard when focus happens in the same gesture), then bring the form into view.
    var card = $('#register');
    $$('[data-to-form]').forEach(function (a) {
      a.addEventListener('click', function (e) {
        if (!card) return;
        e.preventDefault();
        var name = $('#f-name');
        try { name.focus({ preventScroll: true }); } catch (x) { name.focus(); }
        card.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    });
    // Mobile sticky button: only once the form has scrolled off the top of the screen
    var mCta = $('#m-cta');
    if (mCta && card && 'IntersectionObserver' in window) {
      new IntersectionObserver(function (es) {
        var en = es[0];
        mCta.classList.toggle('show', !en.isIntersecting && en.boundingClientRect.top < 0);
      }).observe(card);
    }

    var form = $('#reg-form');
    if (!form) return;
    initForm(form);
  }

  function initForm(form) {
    // Countries that get the SMS box: the US and US territories on +1. Everything else (incl. Canada) gets WhatsApp,
    // because the A2P campaign covers US numbers only. Same rules as /sms (site/assets/form.js).
    var F = window.PNSForm;
    var phoneEl = $('#f-phone', form);
    var errEl = $('.form-error', form);
    var btn = $('button[type="submit"]', form);
    var btnLabel = btn.textContent;
    var boxes = {
      sms: { wrap: $('[data-channel="sms"]', form), input: $('#f-sms', form) },
      whatsapp: { wrap: $('[data-channel="whatsapp"]', form), input: $('#f-whatsapp', form) },
    };
    if (!C.phoneRequired) $$('[data-phone-optional]', form).forEach(function (el) { el.hidden = false; });

    var tz = '';
    try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch (e) {}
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

    var countryKnown = !!tzCountry;
    var mode = 'both';
    function setMode(next) {
      mode = next;
      ['sms', 'whatsapp'].forEach(function (ch) {
        var show = mode === 'both' || mode === ch;
        boxes[ch].wrap.hidden = !show;
        if (!show) boxes[ch].input.checked = false; // never submit consent from a box the visitor can't see
      });
    }
    var modeFor = F.consentMode;
    setMode(modeFor(tzCountry));

    // Phone widget (flag + dial code), loaded after this file so a slow CDN never blocks registration.
    var iti = null;
    function selectedCountry() { try { return ((iti && iti.getSelectedCountry()) || {}).iso2 || ''; } catch (e) { return ''; } }
    function initIti() {
      if (iti || !phoneEl || !window.intlTelInput) return;
      var ready = false;
      iti = window.intlTelInput(phoneEl, {
        initialCountryLookup: function () {
          return Promise.race([
            fetch('/.netlify/functions/geo', { cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : {}; }).then(function (j) { return j.country || ''; }).catch(function () { return ''; }),
            new Promise(function (res) { setTimeout(function () { res(''); }, 1500); }), // never wait longer than 1.5 s
          ]).then(function (geo) {
            var cc = geo || tzCountry;
            countryKnown = !!cc;
            return cc || 'us';
          });
        },
        countryOrder: ['us', 'ca', 'gb', 'au', 'nz', 'ng', 'za', 'gh', 'ke'],
        separateDialCode: false, // typing "+" must not open the country search (OOK lesson: it swallowed +44 numbers)
        countrySearch: true,
        formatAsYouType: true,
        strictMode: false,       // lenient: never stop people typing their number
      });
      phoneEl.addEventListener('countrychange', function () {
        if (ready) countryKnown = true;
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

    // Consent proof: the exact label text the visitor saw + the version on the same element (index.html).
    function consentText(ch) { var l = $('label', boxes[ch].wrap); return clean(l ? l.textContent : ''); }
    function consentVersion(ch) { return boxes[ch].wrap.getAttribute('data-consent-version') || ''; }

    function fallbackE164(raw) { return F.fallbackE164(raw, tzCountry); }
    function cookie(n) { var m = document.cookie.match('(?:^|; )' + n + '=([^;]*)'); return m ? decodeURIComponent(m[1]) : ''; }
    function fail(msg, focusEl) {
      errEl.textContent = msg;
      if (focusEl) { try { focusEl.focus(); } catch (e) {} }
    }

    var submitting = false;
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      if (submitting) return;
      errEl.textContent = '';

      var name = F.splitName(form.full_name.value);
      var fullName = name.full;
      var email = clean(form.email.value).toLowerCase();
      var phoneRaw = clean(phoneEl ? phoneEl.value : '');
      var digits = phoneRaw.replace(/\D/g, '');
      var smsYes = !boxes.sms.wrap.hidden && boxes.sms.input.checked;
      var waYes = !boxes.whatsapp.wrap.hidden && boxes.whatsapp.input.checked;

      if (!fullName) return fail('Please type your full name.', form.full_name);
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return fail("That email doesn't look right. Please check it.", form.email);
      if (digits.length > 0 && digits.length < 7) return fail('That mobile number looks too short. Please check it.', phoneEl);
      if (C.phoneRequired && digits.length === 0) return fail('Please add your mobile number.', phoneEl);
      if ((smsYes || waYes) && digits.length === 0) return fail('Please add your mobile number to get messages, or untick the box.', phoneEl);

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
      // No usable number -> no messaging consent, whatever the box says (we couldn't message them anyway)
      if (!e164) { smsYes = false; waYes = false; }

      var now = new Date().toISOString();
      var data = {
        first_name: name.first, last_name: name.last, full_name: fullName, email: email,
        phone_raw: phoneRaw, phone: e164, phone_country: country,
        sms_consent: smsYes, sms_consent_at: smsYes ? now : '', sms_consent_version: smsYes ? consentVersion('sms') : '', sms_consent_text: smsYes ? consentText('sms') : '',
        whatsapp_consent: waYes, whatsapp_consent_at: waYes ? now : '', whatsapp_consent_version: waYes ? consentVersion('whatsapp') : '', whatsapp_consent_text: waYes ? consentText('whatsapp') : '',
        consent_boxes_shown: mode,
        page_url: location.href, timezone: tz, registered_at: now,
        hero_variant: window.PNS_HERO || '',
        meta_event_id: 'reg_' + (window.crypto && crypto.randomUUID ? crypto.randomUUID() : Date.now() + '_' + Math.random().toString(36).slice(2)),
        fbp: cookie('_fbp'),
        fbc: cookie('_fbc') || (attr.fbclid ? 'fb.1.' + (attr.at || Date.now()) + '.' + attr.fbclid : ''),
        internal: !!window.PNS_INTERNAL,
        company: form.company ? form.company.value : '',
      };
      ATTR_KEYS.forEach(function (k) { data[k] = attr[k] || ''; }); // this URL's ad, else the last ad click (45 days)

      submitting = true;
      btn.disabled = true;
      btn.textContent = 'Saving your seat...';

      // 1) Netlify Forms backup (every field, as strings)
      var nf = new URLSearchParams();
      nf.set('form-name', 'funnel-registration');
      Object.keys(data).forEach(function (k) { nf.set(k, data[k] === true ? 'true' : data[k] === false ? 'false' : String(data[k])); });
      var backup = fetch('/', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: nf.toString() })
        .then(function (r) { return r.ok; }).catch(function () { return false; });
      // 2) GHL + Meta CAPI through the register function
      var server = fetch('/.netlify/functions/register', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) })
        .then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; });

      Promise.all([backup, server]).then(function (res) {
        var savedBackup = res[0], s = res[1];
        var inGhl = !!(s && s.ok && s.ghl === 'ok');
        if (!savedBackup && !inGhl) {
          submitting = false;
          btn.disabled = false;
          btn.textContent = btnLabel;
          errEl.textContent = 'Something went wrong on our side. Please try again.';
          return;
        }
        var reg = { first_name: data.first_name, email: data.email, sms: smsYes, at: Date.now() };
        saveReg(reg);
        var wait = 0;
        if (window.fbq && !data.internal) {
          try { window.fbq('track', 'CompleteRegistration', { content_name: 'pns2027' }, { eventID: data.meta_event_id }); } catch (x) {}
          wait = 350; // let the pixel request leave before the page changes
        }
        setTimeout(function () { location.href = (C.vipLive ? '/vip' : '/confirmed') + '#r=' + b64url(JSON.stringify(reg)); }, wait);
      });
    });

    // Ready: send any submit that was tapped before this file loaded (see the guard script under the form)
    window.__pnsReady = true;
    if (form.getAttribute('data-pending') === '1') {
      form.removeAttribute('data-pending');
      btn.disabled = false;
      btn.textContent = btnLabel;
      if (form.requestSubmit) form.requestSubmit(); else form.dispatchEvent(new Event('submit', { cancelable: true }));
    }
  }

  // =====================================================================
  // Thank-you page (/confirmed). VIP view ONLY from ?vip=1 in the URL, never from stored state.
  // =====================================================================
  function initConfirmed() {
    var reg = readReg();
    var vip = new URLSearchParams(location.search).get('vip') === '1';
    $$('[data-vip]').forEach(function (el) { el.hidden = !vip; });
    $$('[data-ga]').forEach(function (el) { el.hidden = vip; });
    if (!vip && reg.first_name) {
      $$('[data-name-h1]').forEach(function (el) { el.hidden = false; $('[data-fill="first-name"]', el).textContent = reg.first_name; });
      $$('[data-noname-h1]').forEach(function (el) { el.hidden = true; });
    }
    fillCalendar(document, vip);
    if (vip) trackVipPurchase(reg);

    // Step 2: Readiness Score. Launch-day version (no button) until config.scoreUrl is set.
    var live = !!C.scoreUrl;
    $$('[data-score="soon"]').forEach(function (el) { el.hidden = live; });
    $$('[data-score="live"]').forEach(function (el) { el.hidden = !live; });
    var scoreBtn = $('#score-btn');
    if (live && scoreBtn) {
      scoreBtn.addEventListener('click', function () {
        // Built at click time; personal details go in the #fragment, never the query string
        var f = new URLSearchParams({ email: reg.email || '', first_name: reg.first_name || '' });
        scoreBtn.href = C.scoreUrl + '#' + f.toString();
      });
      scoreBtn.href = C.scoreUrl;
    }

    // SMS line only for people who ticked the SMS box
    $$('[data-sms-line]').forEach(function (el) { el.hidden = !reg.sms; });

    // "Send the link"
    var shareBtn = $('#share-btn');
    var shareMsg = $('#share-msg');
    if (shareBtn) {
      var text = shareBtn.getAttribute('data-message');
      var mobile = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
      shareBtn.addEventListener('click', function (e) {
        e.preventDefault();
        if (navigator.share) { navigator.share({ text: text }).catch(function () {}); return; }
        if (mobile) { location.href = 'sms:?&body=' + encodeURIComponent(text); return; }
        var done = function () { if (shareMsg) { shareMsg.textContent = 'Copied. Paste it into a message or an email.'; shareMsg.hidden = false; } };
        if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, function () { window.prompt('Copy this message:', text); });
        else window.prompt('Copy this message:', text);
      });
    }
  }

  // Meta Purchase ($47) on /confirmed?vip=1 (the checkout's after-payment redirect). Browser only; once per buyer.
  function trackVipPurchase(reg) {
    if (!window.fbq || window.PNS_INTERNAL) return;
    var qs = new URLSearchParams(location.search);
    var pid = '';
    (C.purchaseIdParams || []).some(function (k) { pid = qs.get(k) || ''; return !!pid; });
    var id = pid ? 'vip_' + pid : (reg.email ? 'vip_' + reg.email : 'vip_anon');
    var key = 'pns_vip_purchase_' + id;
    try { if (localStorage.getItem(key)) return; localStorage.setItem(key, String(Date.now())); } catch (e) {}
    try { window.fbq('track', 'Purchase', { value: C.vipPrice, currency: 'USD', content_name: 'pns2027_vip' }, { eventID: id.slice(0, 99) }); } catch (e) {}
  }

  // =====================================================================
  // VIP offer page (/vip). Only reached when config.vipLive is true.
  // =====================================================================
  function initVip() {
    var reg = readReg();
    if (reg.first_name) {
      $$('[data-name-h1]').forEach(function (el) { el.hidden = false; $('[data-fill="first-name"]', el).textContent = reg.first_name; });
      $$('[data-noname-h1]').forEach(function (el) { el.hidden = true; });
    }
    wistia($('#vip-vsl'), C.vipVslWistiaId);
    var handoff = '#r=' + b64url(JSON.stringify(reg));
    $$('[data-vip-decline]').forEach(function (a) { a.href = '/confirmed' + handoff; });

    var url = checkoutUrl(C.vipCheckoutUrl, reg.email);
    var sent = false;
    $$('[data-vip-buy]').forEach(function (a) {
      if (!url) { // checkout not ready: the button can't be used
        a.setAttribute('aria-disabled', 'true');
        a.removeAttribute('href');
        a.innerHTML = '<span class="ph-copy">Checkout opens soon</span>';
        return;
      }
      a.href = url;
      a.addEventListener('click', function () {
        if (sent || !reg.email) return;
        sent = true;
        // Tells GHL the checkout started (tag only, never a second registration). keepalive survives the page change.
        try {
          fetch('/.netlify/functions/register', { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ event: 'vip_checkout_started', email: reg.email, first_name: reg.first_name, internal: !!window.PNS_INTERNAL }) }).catch(function () {});
        } catch (e) {}
      });
    });
  }

  // =====================================================================
  // /live: holding page until config.liveYoutubeId is set, then the YouTube embed (+ optional buy button)
  // =====================================================================
  function initLive() {
    fillCalendar(document, false);
    var id = C.liveYoutubeId;
    if (id) {
      $$('[data-live="holding"]').forEach(function (el) { el.hidden = true; });
      var box = $('#live-video');
      box.hidden = false;
      $('.vsl', box).innerHTML = '<iframe src="https://www.youtube-nocookie.com/embed/' + encodeURIComponent(id) + '?rel=0&playsinline=1" title="Prepared, Not Scared 2027, live" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe>';
      if (C.liveBuyUrl) {
        var buy = $('#live-buy');
        buy.hidden = false;
        var a = $('a', buy);
        a.href = checkoutUrl(C.liveBuyUrl, (readReg() || {}).email);
        a.textContent = C.liveBuyLabel || a.textContent;
      }
    }
  }
})();
