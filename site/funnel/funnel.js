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
  var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  // "#e=<email>&n=<first name>" (GHL campaign emails, which can't build base64). Values are URL-decoded; a literal
  // "+" is kept (GHL doesn't encode merge fields, and plus-addressed emails must survive).
  function hashParams() {
    var out = {};
    location.hash.replace(/^#/, '').split('&').forEach(function (kv) {
      var i = kv.indexOf('=');
      if (i > 0) { try { out[kv.slice(0, i)] = decodeURIComponent(kv.slice(i + 1)); } catch (e) { out[kv.slice(0, i)] = kv.slice(i + 1); } }
    });
    return out;
  }
  // Who this is: #r=<base64url JSON> (our pages, the confirmation email), then #e=&n= (GHL campaign emails),
  // then sessionStorage, then localStorage (45 days). A link always wins over what's stored on the device.
  function readReg() {
    var r = {};
    var m = location.hash.match(/(?:^#|&)r=([A-Za-z0-9_-]+)/);
    var hp = hashParams();
    var fromLink = !!m || hp.e != null;
    if (m) { try { r = JSON.parse(unb64url(m[1])); } catch (e) { r = {}; } }
    if (!r.email && hp.e != null) {
      var em = clean(hp.e).toLowerCase();
      var nm = clean(hp.n);
      if (/[{}]/.test(nm)) nm = ''; // the merge failed ("{{contact.first_name}}"): treat as no name
      if (EMAIL_RE.test(em)) r = { first_name: nm, email: em };
    }
    var stored = {};
    try { stored = JSON.parse(sessionStorage.getItem('pns_reg') || '{}'); } catch (e) { stored = {}; }
    if (!stored.email) { try { var l = JSON.parse(localStorage.getItem('pns_reg') || '{}'); if (l.at && Date.now() - l.at < 45 * 864e5) stored = l; } catch (e) {} }
    if (!r.email) r = stored;
    else if (stored.email && clean(stored.email).toLowerCase() === clean(r.email).toLowerCase()) {
      // Same person: keep what the device already knew (texts opt-in, name if the link had none, first-seen time)
      r = { first_name: r.first_name || stored.first_name, email: r.email, sms: r.sms === true || stored.sms === true, at: stored.at || r.at };
    }
    r = { first_name: clean(r.first_name), email: clean(r.email).toLowerCase(), sms: r.sms === true, at: r.at || Date.now() };
    if (!EMAIL_RE.test(r.email)) r.email = '';
    if (r.email) saveReg(r);
    if (fromLink) { try { history.replaceState(null, '', location.pathname + location.search); } catch (e) {} } // strip the fragment
    return r;
  }

  // ---- Shared: video embeds, calendar links ----
  // Player colour: Brand's red. Every page with a player (/, /vip, /score) is in the new look (Brand, Dec 18).
  var PLAYER_COLOR = 'D6281B';
  function wistia(box, id) {
    if (!box || !id) return;
    box.innerHTML = '<iframe src="https://fast.wistia.net/embed/iframe/' + encodeURIComponent(id) + '?playerColor=' + PLAYER_COLOR + '" title="Video" allow="autoplay; fullscreen" allowfullscreen loading="eager"></iframe>';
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
  else if (page === 'score') initScore();

  // =====================================================================
  // Registration page
  // =====================================================================
  function initRegister() {
    wistia($('#reg-vsl'), C.regVslWistiaId);
    if (!C.regVslWistiaId && C.regVslComingSoon === false) $$('#reg-vsl .play, #reg-vsl .soon').forEach(function (el) { el.remove(); });
    if (C.showOfferFaq) $$('[data-offer-faq]').forEach(function (el) { el.hidden = false; });
    if (C.showStudentMessages) $$('[data-student-messages]').forEach(function (el) { if (el.querySelector('li')) el.hidden = false; });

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
    // Mobile sticky button: only once the form has scrolled off the top of the screen, and never while a section's own
    // button is on screen, so two red buttons never stack (Brand, Dec 18). A rAF-throttled scroll check rather than an
    // IntersectionObserver: on a phone the form starts below the fold, so a fast fling can carry it from "below" to
    // "above" without it ever intersecting, and an observer would never fire.
    var mCta = $('#m-cta');
    if (mCta && card) {
      var btns = $$('main [data-to-form]'), queued = false;
      var check = function () {
        queued = false;
        var vh = window.innerHeight || document.documentElement.clientHeight;
        var formGone = card.getBoundingClientRect().bottom < 0;
        // A section button within 200px of the screen counts as on screen (Dec 19 sweep): the bar no longer flashes on for
        // the 40-80px gaps between one section's button and the next.
        var NEAR = 200;
        var btnOnScreen = btns.some(function (b) { var r = b.getBoundingClientRect(); return r.bottom > -NEAR && r.top < vh + NEAR; });
        mCta.classList.toggle('show', formGone && !btnOnScreen);
      };
      var queue = function () { if (!queued) { queued = true; (window.requestAnimationFrame || setTimeout)(check); } };
      window.addEventListener('scroll', queue, { passive: true });
      window.addEventListener('resize', queue);
      check();
    }
    // Marker marks draw themselves on as they come into view (Brand v3: "the marker draws itself on").
    // Without JS, without IntersectionObserver or with reduced motion they are simply there: the undrawn state
    // only applies under html.mk-anim.
    var marks = $$('[data-mk]');
    var still = (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) || /[?&]still\b/.test(location.search); // ?still = every mark drawn (screenshots)
    if (marks.length && 'IntersectionObserver' in window && !still) {
      document.documentElement.classList.add('mk-anim');
      var io = new IntersectionObserver(function (es) {
        es.forEach(function (en) { if (en.isIntersecting) { en.target.classList.add('on'); io.unobserve(en.target); } });
      }, { rootMargin: '0px 0px -12% 0px', threshold: 0.6 });
      marks.forEach(function (m) { io.observe(m); });
    }

    initNews(still);

    var form = $('#reg-form');
    if (!form) return;
    initForm(form);
  }

  // News carousel (#fear, Charles Dec 19): the list is cloned once (aria-hidden, so it is read once) and the track
  // scrolls up by exactly one list, at about 24 px a second. It only runs while on screen, and pauses on hover, keyboard
  // focus or a touch. With reduced motion, ?still or no IntersectionObserver it stays a plain list you can scroll.
  function initNews(still) {
    var win = $('[data-news] .news-win'), track = win && win.querySelector('.news-track'), list = track && track.querySelector('.news-list');
    if (!list || still || !('IntersectionObserver' in window)) return;
    var copy = list.cloneNode(true);
    copy.setAttribute('aria-hidden', 'true');
    track.appendChild(copy);
    document.documentElement.classList.add('news-anim');
    var setDur = function () { track.style.setProperty('--news-dur', Math.max(20, Math.round(list.offsetHeight / 24)) + 's'); };
    setDur();
    window.addEventListener('resize', setDur);
    new IntersectionObserver(function (es) { win.classList.toggle('run', es[0].isIntersecting); }).observe(win);
    // Brand (Dec 19): the card pictures are lazy and sit inside the clipped window, so Chrome may fetch each one only as it
    // slides in. Once the window is within about a screen of view, ask for all of them (the clone's copies come from cache).
    var pre = new IntersectionObserver(function (es) {
      if (!es[0].isIntersecting) return;
      pre.disconnect();
      Array.prototype.forEach.call(track.querySelectorAll('img[loading="lazy"]'), function (img) { img.loading = 'eager'; });
    }, { rootMargin: '900px 0px' });
    pre.observe(win);
    var t;
    win.addEventListener('touchstart', function () { clearTimeout(t); win.classList.add('hold'); }, { passive: true });
    win.addEventListener('touchend', function () { clearTimeout(t); t = setTimeout(function () { win.classList.remove('hold'); }, 1500); }, { passive: true });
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
    // The consent box(es) stay out of sight until the visitor starts typing a mobile number (Charles, Dec 18:
    // too much text on the form). Pages without the gate attribute show them at once.
    // Accounts' conditions (Dec 18): a box NEVER starts ticked (incl. autofill / back button); an unticked box never
    // blocks submit; if the phone field is cleared the box hides AND is unticked, so it can't be submitted.
    var gated = form.hasAttribute('data-optin-on-phone');
    function untickAll() { boxes.sms.input.checked = false; boxes.whatsapp.input.checked = false; }
    untickAll();
    var phoneTyped = !gated;
    function setMode(next) {
      mode = next;
      ['sms', 'whatsapp'].forEach(function (ch) {
        var show = phoneTyped && (mode === 'both' || mode === ch);
        boxes[ch].wrap.hidden = !show;
        if (!show) boxes[ch].input.checked = false; // never submit consent from a box the visitor can't see
      });
    }
    var modeFor = F.consentMode;
    setMode(modeFor(tzCountry));
    if (gated && phoneEl) {
      var reveal = function () {
        var has = /\d/.test(phoneEl.value);
        if (has !== phoneTyped) { phoneTyped = has; setMode(mode); } // hiding unticks (setMode)
      };
      phoneEl.addEventListener('input', reveal);
      phoneEl.addEventListener('change', reveal); // autofill
      reveal(); // a value restored by the browser (back button)
    }
    // Back/forward cache restores the page as it was left: untick again so a box never comes back ticked.
    window.addEventListener('pageshow', function (ev) { if (ev.persisted) untickAll(); });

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
        placeholderNumberPolicy: 'OFF',  // Dec 19 sweep: a grey sample number ("+1 201-555-0123") can look already filled in (v29 name)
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

    [form.full_name, form.email, phoneEl].forEach(function (el) {
      if (el) el.addEventListener('input', function () { if (el.hasAttribute('aria-invalid')) { el.removeAttribute('aria-invalid'); errEl.textContent = ''; } });
    });
    if (errEl.id) [form.full_name, form.email, phoneEl].forEach(function (el) { if (el) el.setAttribute('aria-describedby', errEl.id); });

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

      // Dec 19 sweep: check every field at once and outline each one that needs fixing (aria-invalid), so nobody has to
      // submit three times to find three problems. The message (Copy's words) is still the first problem's, and the
      // cursor goes to that field.
      var bad = [];
      if (!fullName) bad.push(['Please type your full name.', form.full_name]);
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) bad.push(["That email doesn't look right. Please check it.", form.email]);
      if (digits.length > 0 && digits.length < 7) bad.push(['That mobile number looks too short. Please check it.', phoneEl]);
      else if (C.phoneRequired && digits.length === 0) bad.push(['Please add your mobile number.', phoneEl]);
      else if ((smsYes || waYes) && digits.length === 0) bad.push(['Please add your mobile number to get messages, or untick the box.', phoneEl]);
      [form.full_name, form.email, phoneEl].forEach(function (el) { if (el) el.removeAttribute('aria-invalid'); });
      if (bad.length) {
        bad.forEach(function (b) { if (b[1]) b[1].setAttribute('aria-invalid', 'true'); });
        return fail(bad[0][0], bad[0][1]);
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
        company: form.pns_hp ? form.pns_hp.value : '',   // spam trap; the field is pns_hp, not "company", so browser autofill never fills it (Dec 19 sweep)
      };
      ATTR_KEYS.forEach(function (k) { data[k] = attr[k] || ''; }); // this URL's ad, else the last ad click (45 days)

      submitting = true;
      btn.disabled = true;
      btn.textContent = 'Saving your seat...';

      // 1) Netlify Forms backup (every field, as strings)
      var nf = new URLSearchParams();
      nf.set('form-name', 'funnel-registration');
      Object.keys(data).forEach(function (k) { nf.set(k, data[k] === true ? 'true' : data[k] === false ? 'false' : String(data[k])); });
      nf.set('pns_hp', data.company);   // Netlify's honeypot field (form attribute netlify-honeypot)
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
        // Second chance for reminders on /confirmed (Accounts, Dec 18), only if no box was ticked. This tab only
        // (sessionStorage), never in a URL: the number must not reach the page address the pixel reports.
        try {
          var och = F.consentMode(country);
          if (!smsYes && !waYes && data.phone && (och === 'sms' || och === 'whatsapp')) {
            sessionStorage.setItem('pns_optin', JSON.stringify({ email: data.email, phone: data.phone, cc: data.phone_country, ch: och, internal: !!data.internal, at: Date.now() }));
          } else sessionStorage.removeItem('pns_optin');
        } catch (x) {}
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
      // Who she is travels in the #fragment (never the query string), so /score doesn't ask again
      scoreBtn.href = C.scoreUrl + (reg.email ? '#r=' + b64url(JSON.stringify({ first_name: reg.first_name, email: reg.email, sms: reg.sms })) : '');
    }
    $$('[data-fill="score-minutes"]').forEach(function (el) { el.textContent = C.scoreMinutes; });

    // SMS line only for people who ticked the SMS box
    $$('[data-sms-line]').forEach(function (el) { el.hidden = !reg.sms; });
    if (!vip) initOptinAgain(reg);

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

  // Second chance for text / WhatsApp reminders on /confirmed (Accounts, Dec 18). Shown only when THIS tab has just
  // registered without ticking a box (sessionStorage pns_optin from the form on /), same email, within 2 hours.
  // One channel (SMS for US numbers, WhatsApp otherwise), unticked, optional. Sent as event messaging_optin.
  function initOptinAgain(reg) {
    var box = $('#optin-again');
    if (!box) return;
    var o = null;
    try { o = JSON.parse(sessionStorage.getItem('pns_optin') || 'null'); } catch (e) { o = null; }
    if (!o || !o.email || !/^\+[1-9]\d{7,14}$/.test(o.phone || '') || (o.ch !== 'sms' && o.ch !== 'whatsapp')) return;
    if (!(Date.now() - o.at < 2 * 3600e3) || (reg.email && reg.email !== o.email)) return;
    var form = $('form', box), errEl = $('.form-error', form), btn = $('button[type="submit"]', form), done = $('.optin-done', box);
    var btnLabel = btn.textContent;
    var wrap = $('[data-channel="' + o.ch + '"]', form);
    var input = $('input[type="checkbox"]', wrap);
    $$('[data-ch]', box).forEach(function (el) { el.hidden = el.getAttribute('data-ch') !== o.ch; });
    $$('.optin', form).forEach(function (w) { w.hidden = w !== wrap; $('input[type="checkbox"]', w).checked = false; });
    var m = /^\+1(\d{3})(\d{3})(\d{4})$/.exec(o.phone);
    $('[data-fill="optin-phone"]', box).textContent = m ? '+1 (' + m[1] + ') ' + m[2] + '-' + m[3] : o.phone;
    box.hidden = false;
    window.addEventListener('pageshow', function (ev) { if (ev.persisted) input.checked = false; }); // never comes back ticked

    var sending = false;
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      if (sending) return;
      errEl.textContent = '';
      if (!input.checked) { errEl.textContent = 'Tick the box to get the reminders.'; return; }
      sending = true;
      btn.disabled = true;
      btn.textContent = 'Saving...';
      var now = new Date().toISOString();
      var data = { event: 'messaging_optin', email: o.email, phone: o.phone, phone_country: o.cc, page_url: location.origin + location.pathname,
        internal: !!o.internal, company: (form.pns_hp && form.pns_hp.value) || '' };
      data[o.ch + '_consent'] = true;
      data[o.ch + '_consent_at'] = now;
      data[o.ch + '_consent_version'] = wrap.getAttribute('data-consent-version') || '';
      data[o.ch + '_consent_text'] = clean($('label', wrap).textContent);
      var nf = new URLSearchParams();
      nf.set('form-name', 'messaging-optin');
      Object.keys(data).forEach(function (k) { if (k !== 'event') nf.set(k, data[k] === true ? 'true' : data[k] === false ? 'false' : String(data[k])); });
      nf.set('pns_hp', data.company);
      var backup = fetch('/', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: nf.toString() })
        .then(function (r) { return r.ok; }).catch(function () { return false; });
      var server = fetch('/.netlify/functions/register', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) })
        .then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; });
      Promise.all([backup, server]).then(function (res) {
        var s = res[1];
        if (!res[0] && !(s && s.ok && s.ghl === 'ok')) {
          sending = false;
          btn.disabled = false;
          btn.textContent = btnLabel;
          errEl.textContent = 'Something went wrong on our side. Please try again.';
          return;
        }
        try { sessionStorage.removeItem('pns_optin'); } catch (x) {}
        form.hidden = true;
        done.textContent = o.ch === 'sms'
          ? "Done. We'll text you before each night. Reply STOP at any time to end them."
          : "Done. We'll message you on WhatsApp before each night. Reply STOP at any time to end them.";
        done.hidden = false;
        if (o.ch === 'sms' && reg.email) { reg.sms = true; saveReg(reg); }
      });
    });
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
  // =====================================================================
  // Readiness Score (/score). Every word comes from /funnel/score-content.js; scoring from /funnel/score-core.js.
  // One question per screen, tap = next. The result is shown in WORDS only (never a number).
  // =====================================================================
  function initScore() {
    var D = window.PNS_SCORE_DATA, S = window.PNSScore;
    var app = $('#score-app');
    if (!D || !S || !app) return;
    var reg = readReg();
    var steps = D.profile.map(function (q) { return { kind: 'profile', q: q }; })
      .concat(D.questions.map(function (q) { return { kind: 'scored', q: q }; }));
    var i = -1, profile = {}, answers = {}, busy = false;
    var sec = { intro: $('#sc-intro', app), q: $('#sc-q', app), gate: $('#sc-gate', app), result: $('#sc-result', app) };
    var bar = $('.sc-progress span', app);

    function esc(x) { return String(x).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
    // A string, or {text, draft}: drafts are wrapped so ?marks=1 shows them in yellow.
    function txt(x, draft) {
      var t = typeof x === 'string' ? x : x.text;
      return (draft || (x && x.draft)) ? '<span class="ph-copy">' + esc(t) + '</span>' : esc(t);
    }
    function put(el, x, draft) { if (el) el.innerHTML = txt(x, draft); }
    function show(name) {
      Object.keys(sec).forEach(function (k) { sec[k].hidden = k !== name; });
      $('.sc-progress', app).hidden = name !== 'q';
      try { window.scrollTo(0, 0); } catch (e) {}
    }

    // ---- Intro ----
    put($('[data-sc="title"]', sec.intro), D.intro.title);
    $('[data-sc="lines"]', sec.intro).innerHTML = D.intro.lines.map(function (l) { return '<p>' + txt(l) + '</p>'; }).join('');
    put($('[data-sc="time"]', sec.intro), D.intro.time);
    var startBtn = $('[data-sc="start"]', sec.intro);
    put(startBtn, D.intro.start);
    startBtn.addEventListener('click', function () { i = 0; renderStep(); });
    put($('.sc-back', sec.q), D.back);
    put($('.sc-back', sec.gate), D.back);

    // ---- Questions ----
    function renderStep() {
      var st = steps[i], q = st.q;
      busy = false;
      bar.style.width = Math.round(100 * i / steps.length) + '%';
      var qText = $('.sc-qtext', sec.q);
      put(qText, q.text, !!q.draft);
      var help = $('.sc-help', sec.q);
      if (help) { help.hidden = !q.help; help.innerHTML = q.help ? txt(q.help) : ''; }
      var opts = $('.sc-opts', sec.q);
      var nextBtn = $('.sc-next', sec.q);
      var list = st.kind === 'profile' ? q.options.map(function (o) { return { val: o.code, label: o.label, exclusive: o.exclusive }; })
        : D.scale.map(function (o) { return { val: o.v, label: o.label }; });
      var current = st.kind === 'profile' ? profile[q.code] : answers[q.code];
      opts.innerHTML = list.map(function (o) {
        var on = q.multi ? (current || []).indexOf(o.val) !== -1 : current === o.val;
        return '<button type="button" class="sc-opt" aria-pressed="' + (on ? 'true' : 'false') + '" data-val="' + esc(o.val) + '"' + (o.exclusive ? ' data-exclusive="1"' : '') + '>' + txt(o.label, st.kind === 'profile' && q.draft) + '</button>';
      }).join('');
      nextBtn.hidden = !q.multi;
      if (q.multi) { put(nextBtn, q.next || 'Next'); nextBtn.disabled = !(current && current.length); }
      $$('.sc-opt', opts).forEach(function (b, n) {
        b.addEventListener('click', function () {
          if (busy) return;
          var val = list[n].val;
          if (q.multi) {
            var sel = (profile[q.code] || []).slice();
            var at = sel.indexOf(val);
            if (at !== -1) sel.splice(at, 1);
            else if (list[n].exclusive) sel = [val];
            else { sel = sel.filter(function (v) { return !list.some(function (o) { return o.exclusive && o.val === v; }); }); sel.push(val); }
            profile[q.code] = sel;
            $$('.sc-opt', opts).forEach(function (x, k) { x.setAttribute('aria-pressed', sel.indexOf(list[k].val) !== -1 ? 'true' : 'false'); });
            nextBtn.disabled = !sel.length;
            return;
          }
          busy = true;
          if (st.kind === 'profile') profile[q.code] = val; else answers[q.code] = val;
          $$('.sc-opt', opts).forEach(function (x) { x.setAttribute('aria-pressed', x === b ? 'true' : 'false'); });
          setTimeout(advance, 150);
        });
      });
      show('q');
      try { qText.focus({ preventScroll: true }); } catch (e) {}
    }
    $('.sc-next', sec.q).addEventListener('click', function () { if ((profile[steps[i].q.code] || []).length) advance(); });
    function advance() {
      i++;
      if (i < steps.length) return renderStep();
      if (reg.email) return finish();
      renderGate();
    }
    $('.sc-back', sec.q).addEventListener('click', function (e) {
      e.preventDefault();
      if (i <= 0) { i = -1; show('intro'); return; }
      i--; renderStep();
    });

    // ---- Gate (only when we don't know who this is) ----
    function renderGate() {
      put($('[data-sc="gate-title"]', sec.gate), D.gate.title);
      put($('[data-sc="gate-line"]', sec.gate), D.gate.line);
      put($('[data-sc="gate-first"]', sec.gate), D.gate.firstName);
      put($('[data-sc="gate-email"]', sec.gate), D.gate.email);
      put($('[data-sc="gate-button"]', sec.gate), D.gate.button);
      put($('[data-sc="gate-note"]', sec.gate), D.gate.note);
      show('gate');
    }
    $('.sc-back', sec.gate).addEventListener('click', function (e) { e.preventDefault(); i = steps.length - 1; renderStep(); });
    var gateForm = $('#sc-gate-form', sec.gate);
    gateForm.addEventListener('submit', function (e) {
      e.preventDefault();
      var err = $('.form-error', gateForm);
      var first = clean(gateForm.first_name.value), email = clean(gateForm.email.value).toLowerCase();
      err.textContent = '';
      if (!first) { err.textContent = D.gate.errName; gateForm.first_name.focus(); return; }
      if (!EMAIL_RE.test(email)) { err.textContent = D.gate.errEmail; gateForm.email.focus(); return; }
      reg = { first_name: first, email: email, sms: false, at: Date.now() };
      saveReg(reg);
      finish();
    });

    // ---- Save + result ----
    function finish() {
      var res = S.compute(answers, D);
      save(res);
      remember();
      renderResult(res);
    }
    // The gate note says "We keep your result so you can come back to it": besides GHL, keep the answers on this
    // device (localStorage pns_score, 120 days, through the replay) and reopen on the result when she comes back.
    // Shown only to the same email and the same score_version; nothing is re-sent on a revisit.
    var KEEP_KEY = 'pns_score', KEEP_DAYS = 120;
    function remember() {
      try { localStorage.setItem(KEEP_KEY, JSON.stringify({ v: D.version, email: reg.email, answers: answers, profile: profile, at: Date.now() })); } catch (e) {}
    }
    function recall() {
      try {
        var k = JSON.parse(localStorage.getItem(KEEP_KEY) || 'null');
        if (!k || k.v !== D.version || !k.at || Date.now() - k.at > KEEP_DAYS * 864e5) return null;
        if (!reg.email || String(k.email || '').toLowerCase() !== reg.email) return null;
        if (!D.questions.every(function (q) { return typeof k.answers[q.code] === 'number'; })) return null;
        return k;
      } catch (e) { return null; }
    }
    function save(res) {
      var data = {
        event: 'score_completed', email: reg.email, first_name: reg.first_name || '',
        score_version: D.version, score_band: res.band, score_start_area: res.start, score_areas: res.areas,
        score_answers: S.answerString(answers, D), score_at: new Date().toISOString(),
        internal: !!window.PNS_INTERNAL, company: '',
      };
      D.profile.forEach(function (p) { var v = profile[p.code]; data[p.field] = Array.isArray(v) ? v.join(',') : (v || ''); });
      try {
        fetch('/.netlify/functions/register', { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) }).catch(function () {});
      } catch (e) {}
      // Netlify Forms backup copy (form "readiness-score")
      var nf = new URLSearchParams();
      nf.set('form-name', 'readiness-score');
      Object.keys(data).forEach(function (k) { nf.set(k, data[k] === true ? 'true' : data[k] === false ? 'false' : String(data[k])); });
      try { fetch('/', { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: nf.toString() }).catch(function () {}); } catch (e) {}
      if (window.fbq && !window.PNS_INTERNAL) { try { window.fbq('trackCustom', 'ReadinessScoreCompleted', { band: res.band }); } catch (e) {} }
    }
    function areaOf(code) { return D.areas.filter(function (a) { return a.code === code; })[0]; }
    function renderResult(res) {
      var band = D.bands.filter(function (b) { return b.code === res.band; })[0];
      var start = areaOf(res.start);
      var R = D.result;
      var clip = (C.scoreBandWistiaIds || {})[res.band];
      var h = '';
      h += '<h1 class="sc-band-h" tabindex="-1">' + txt(R.heading) + ' <span class="k">' + esc(band.name) + '</span></h1>';
      // Dr. Stella's filmed clip for this band (RS1-RS3) above the message. No ID yet = no box (?marks=1 shows the slot).
      if (clip || document.documentElement.classList.contains('copy-marks')) {
        h += '<div class="vsl sc-video" data-band="' + esc(res.band) + '"><div class="vsl-empty"><strong>Video coming</strong><span>'
          + esc(band.name) + ' clip</span></div></div>';
      }
      h += '<p class="sub">' + txt(band.message, band.draft) + '</p>';
      h += '<div class="step sc-start"><h2>' + txt(R.startHere) + ' ' + txt(start.name, start.draft) + '</h2>';
      if (res.gaps.length) {
        h += '<p class="sc-notdone">' + txt(R.notDone) + '</p>';
        h += '<ul class="sc-todo">' + res.gaps.map(function (c) {
          var q = D.questions.filter(function (x) { return x.code === c; })[0];
          return '<li>' + esc(q.text) + '</li>'; // the statement as written (Pack wording)
        }).join('') + '</ul>';
      } else h += '<p>' + txt(R.noGaps) + '</p>';
      h += '<p class="sc-night">' + txt(start.nightLine) + '</p></div>';
      if (res.next.length) h += '<h3>' + txt(R.next) + '</h3><ul class="sc-areas">' + res.next.map(function (c) { var a = areaOf(c); return '<li>' + txt(a.name, a.draft) + '</li>'; }).join('') + '</ul>';
      if (res.good.length) h += '<h3>' + txt(R.good) + '</h3><ul class="sc-areas">' + res.good.map(function (c) { var a = areaOf(c); return '<li>' + txt(a.name, a.draft) + '</li>'; }).join('') + '</ul>';
      h += '<div class="sc-cal"><h2>' + txt(R.calendarTitle) + '</h2>'
        + '<a class="btn btn-block" data-cal="google" href="#">' + txt(R.calendarButton) + '</a>'
        + '<p class="cal-alt"><a data-cal="ics" href="/prepared-not-scared-2027.ics">' + txt(R.calendarAlt) + '</a></p></div>';
      h += '<p class="sc-bring">' + txt(R.bring) + '</p>';
      h += '<p class="sc-retake"><a href="#" data-sc="retake">' + txt(R.retake) + '</a></p>';
      sec.result.innerHTML = h;
      if (clip) wistia($('.sc-video', sec.result), clip);
      fillCalendar(sec.result, false);
      $('[data-sc="retake"]', sec.result).addEventListener('click', function (e) {
        e.preventDefault();
        profile = {}; answers = {}; i = -1; show('intro');
      });
      show('result');
      try { $('.sc-band-h', sec.result).focus({ preventScroll: true }); } catch (e) {}
    }

    var kept = recall();
    if (kept) { answers = kept.answers; profile = kept.profile || {}; i = steps.length; renderResult(S.compute(answers, D)); }
    else show('intro');
  }
})();
