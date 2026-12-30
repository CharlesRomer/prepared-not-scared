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
  // ad_id / adset_id / placement = Meta's {{ad.id}} / {{adset.id}} / {{placement}} URL parameters on Tomi's and Stella's ads (Viktor, Dec 29).
  var MCP_PAGES = { '5087728': 'pns27_organic_stella' }; // ManyChat page id -> campaign
  var ATTR_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'utm_id', 'fbclid', 'ad_id', 'adset_id', 'placement'];
  var attr = (function () {
    var qs = new URLSearchParams(location.search), now = Date.now(), fromUrl = {}, any = false;
    ATTR_KEYS.forEach(function (k) { var v = qs.get(k); if (v) { fromUrl[k] = String(v).slice(0, 300); any = true; } });
    // ManyChat visit (head.js saw ?mcp_token=, already removed) with no utm_source of its own: source manychat, medium dm.
    // Campaign from the ManyChat page id (Charles, Dec 29): 5087728 is Dr. Stella's page. Any other page: campaign left empty.
    if (window.PNS_MCP && !fromUrl.utm_source) {
      fromUrl.utm_source = 'manychat'; fromUrl.utm_medium = fromUrl.utm_medium || 'dm'; any = true;
      var mcpCampaign = MCP_PAGES[String((window.PNS_MCP && window.PNS_MCP.pid) || '')];
      if (mcpCampaign && !fromUrl.utm_campaign) fromUrl.utm_campaign = mcpCampaign;
    }
    if (any) {
      fromUrl.at = now;
      try { localStorage.setItem('pns_attr', JSON.stringify(fromUrl)); } catch (e) {}
      return fromUrl;
    }
    try { var s = JSON.parse(localStorage.getItem('pns_attr') || 'null'); if (s && s.at && now - s.at < 45 * 864e5) return s; } catch (e) {}
    return {};
  })();
  // Every PostHog event from this device carries the ad it came from (super properties), so page views, VIP offer,
  // score and registration can all be cut by campaign / ad / placement. Never any personal data here.
  var AD_PROPS = (function () { var o = {}; ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_id', 'ad_id', 'adset_id', 'placement'].forEach(function (k) { if (attr[k]) o[k] = attr[k]; }); return o; })();
  try { if (Object.keys(AD_PROPS).length && window.posthog && window.posthog.register) window.posthog.register(AD_PROPS); } catch (e) {}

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
  // The hand-off fragment: head.js already read it into window.PNS_HANDOFF and removed it from the address before the
  // analytics loaded (privacy, Dec 25). Fall back to location.hash only if head.js did not run.
  var HASH = typeof window.PNS_HANDOFF === 'string' ? window.PNS_HANDOFF : (location.hash || '');
  // "#e=<email>&n=<first name>" (GHL campaign emails, which can't build base64). Values are URL-decoded; a literal
  // "+" is kept (GHL doesn't encode merge fields, and plus-addressed emails must survive).
  function hashParams() {
    var out = {};
    HASH.replace(/^#/, '').split('&').forEach(function (kv) {
      var i = kv.indexOf('=');
      if (i > 0) { try { out[kv.slice(0, i)] = decodeURIComponent(kv.slice(i + 1)); } catch (e) { out[kv.slice(0, i)] = kv.slice(i + 1); } }
    });
    return out;
  }
  // Who this is: #r=<base64url JSON> (our pages, the confirmation email), then #e=&n= (GHL campaign emails),
  // then sessionStorage, then localStorage (45 days). A link always wins over what's stored on the device.
  function readReg() {
    var r = {};
    var m = HASH.match(/(?:^#|&)r=([A-Za-z0-9_-]+)/);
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
    if (fromLink && /(^#|&)(r|e|n)=/.test(location.hash || '')) { try { history.replaceState(null, '', location.pathname + location.search); } catch (e) {} } // strip the fragment if head.js has not
    return r;
  }

  // ---- Shared: video embeds, calendar links ----
  // Player colour: Brand's red. Every page with a player (/, /vip, /score) is in the new look (Brand, Dec 18).
  var PLAYER_COLOR = 'D6281B';
  function wistia(box, id) {
    if (!box || !id) return;
    var still = (C.wistiaStills || {})[id];
    var q = '?playerColor=' + PLAYER_COLOR + (still ? '&stillUrl=' + encodeURIComponent(location.origin + still) : '');
    box.innerHTML = '<iframe src="https://fast.wistia.net/embed/iframe/' + encodeURIComponent(id) + q + '" title="Video" allow="autoplay; fullscreen" allowfullscreen loading="eager"></iframe>';
  }
  function fillCalendar(root, vip) {
    if (!cal) return;
    $$('[data-cal="google"]', root).forEach(function (a) { a.href = cal.google; a.target = '_blank'; a.rel = 'noopener'; });
    $$('[data-cal="google-vip"]', root).forEach(function (a) { a.href = cal.googleVip; a.target = '_blank'; a.rel = 'noopener'; });
    $$('[data-cal="ics"]', root).forEach(function (a) { a.href = vip ? cal.icsVipPath : cal.icsPath; });
  }

  if (page === 'register') initRegister();
  else if (page === 'confirmed') { initConfirmed(); initSteps(); }
  else if (page === 'live') initLive();
  else if (page === 'vip') initVip();
  else if (page === 'score') initScore();
  else if (page === 'replay') initReplay();
  else if (page === 'pack') initPack();
  else if (page === 'sms') { var smsForm = $('#reg-form'); if (smsForm) initForm(smsForm); } // /sms: the same form + code as the home page

  // =====================================================================
  // Registration page
  // =====================================================================
  function initRegister() {
    var regVsl = (C.regVslUseShort && C.regVslShortWistiaId) || C.regVslWistiaId;
    wistia($('#reg-vsl'), regVsl);
    if (!regVsl && C.regVslComingSoon === false) $$('#reg-vsl .play, #reg-vsl .soon').forEach(function (el) { el.remove(); });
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
    // Mobile sticky button (Charles, Dec 22): pinned to the bottom of the screen once the hero has scrolled off the top,
    // for the rest of the page. Hidden only while the sign-up form itself is on screen (nothing to cover it). A rAF-throttled
    // scroll check rather than an IntersectionObserver: a fast fling can carry the hero from "below" to "above" without
    // it ever intersecting, and an observer would never fire.
    var mCta = $('#m-cta'), hero = $('.hero');
    if (mCta && card && hero) {
      var queued = false;
      var check = function () {
        queued = false;
        var vh = window.innerHeight || document.documentElement.clientHeight;
        var heroGone = hero.getBoundingClientRect().bottom < 0;
        var fr = card.getBoundingClientRect(), formOnScreen = fr.bottom > 0 && fr.top < vh;
        mCta.classList.toggle('show', heroGone && !formOnScreen);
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
  // scrolls up by exactly one list, at about 24 px a second. It only runs while on screen, and pauses for a mouse over it
  // or keyboard focus on it (never for a tap). With reduced motion, ?still or no IntersectionObserver it stays a plain list you can scroll.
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
    // No touch hold (Dec 19): on phones it keeps moving; a cancelled touch used to leave it stopped.
  }

  function initForm(form) {
    // Countries that get the SMS box: the US and US territories on +1. Everything else (incl. Canada) gets WhatsApp,
    // because the A2P campaign covers US numbers only. /sms uses this same code (data-page="sms").
    var F = window.PNSForm;
    var phoneEl = $('#f-phone', form);
    var errEl = $('.form-error', form);
    var btn = $('button[type="submit"]', form);
    var btnLabel = btn.textContent;
    // Three boxes (Dec 30, Twilio error 1401: one opt-in may not cover several uses): sms = event reminders + account/
    // purchase notices, sms_offers = offers and promotions, whatsapp. The two SMS boxes show together for US numbers.
    var CHANNELS = ['sms', 'sms_offers', 'whatsapp'];
    var boxes = {
      sms: { wrap: $('[data-channel="sms"]', form), input: $('#f-sms', form) },
      sms_offers: { wrap: $('[data-channel="sms_offers"]', form), input: $('#f-sms-offers', form) },
      whatsapp: { wrap: $('[data-channel="whatsapp"]', form), input: $('#f-whatsapp', form) },
    };
    var smsModeOf = function (ch) { return ch === 'sms_offers' ? 'sms' : ch; }; // both SMS boxes follow the 'sms' mode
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
    function untickAll() { CHANNELS.forEach(function (ch) { if (boxes[ch].input) boxes[ch].input.checked = false; }); }
    untickAll();
    var phoneTyped = !gated;
    function setMode(next) {
      mode = next;
      CHANNELS.forEach(function (ch) {
        if (!boxes[ch].wrap) return;
        var show = phoneTyped && (mode === 'both' || mode === smsModeOf(ch));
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
      var ticked = function (ch) { return !!(boxes[ch].wrap && !boxes[ch].wrap.hidden && boxes[ch].input.checked); };
      var smsYes = ticked('sms'), offersYes = ticked('sms_offers');
      var waYes = ticked('whatsapp');

      // Dec 19 sweep: check every field at once and outline each one that needs fixing (aria-invalid), so nobody has to
      // submit three times to find three problems. The message (Copy's words) is still the first problem's, and the
      // cursor goes to that field.
      var bad = [];
      if (!fullName) bad.push(['Please type your full name.', form.full_name]);
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) bad.push(["That email doesn't look right. Please check it.", form.email]);
      if (digits.length > 0 && digits.length < 7) bad.push(['That mobile number looks too short. Please check it.', phoneEl]);
      else if (C.phoneRequired && digits.length === 0) bad.push(['Please add your mobile number.', phoneEl]);
      else if ((smsYes || offersYes || waYes) && digits.length === 0) bad.push(['Please add your mobile number to get messages, or untick the box.', phoneEl]);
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
      if (!e164) { smsYes = false; offersYes = false; waYes = false; }

      var now = new Date().toISOString();
      var data = {
        first_name: name.first, last_name: name.last, full_name: fullName, email: email,
        phone_raw: phoneRaw, phone: e164, phone_country: country,
        sms_consent: smsYes, sms_consent_at: smsYes ? now : '', sms_consent_version: smsYes ? consentVersion('sms') : '', sms_consent_text: smsYes ? consentText('sms') : '',
        sms_offers_consent: offersYes, sms_offers_consent_at: offersYes ? now : '', sms_offers_consent_version: offersYes ? consentVersion('sms_offers') : '', sms_offers_consent_text: offersYes ? consentText('sms_offers') : '',
        whatsapp_consent: waYes, whatsapp_consent_at: waYes ? now : '', whatsapp_consent_version: waYes ? consentVersion('whatsapp') : '', whatsapp_consent_text: waYes ? consentText('whatsapp') : '',
        consent_boxes_shown: mode,
        page_url: location.href, timezone: tz, registered_at: now,
        hero_variant: window.PNS_HERO || '',
        // /sms sends nothing to Meta, as live /sms never did (no pixel on that page, and no event id = the server skips CAPI).
        meta_event_id: page === 'sms' ? '' : 'reg_' + (window.crypto && crypto.randomUUID ? crypto.randomUUID() : Date.now() + '_' + Math.random().toString(36).slice(2)),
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
        // Home: exactly as live main@209606d: the person goes on as registered when either save worked (the Netlify backup
        // row is enough; register.js has raised the alert when GHL failed). /sms ONLY: success only when the register
        // function saved the contact (Viktor, Dec 30); a backup-only save asks the person to try again.
        var strict = page === 'sms';
        if (strict ? !inGhl : (!savedBackup && !inGhl)) {
          submitting = false;
          btn.disabled = false;
          btn.textContent = btnLabel;
          errEl.textContent = strict && savedBackup
            ? "We saved your details but couldn't confirm your seat yet. Please try again in a minute."
            : 'Something went wrong on our side. Please try again.';
          return;
        }
        var reg = { first_name: data.first_name, email: data.email, sms: smsYes, at: Date.now() };
        saveReg(reg);
        // /confirmed follow-up (Accounts, Dec 18; Charles via Viktor, Dec 30): this tab only (sessionStorage), never in a URL.
        // US number: the offers box is still to ask (plus the reminders box when it wasn't ticked here). Non-US: the WhatsApp
        // box, only when it wasn't ticked. `ticked` tells /confirmed which case it is; no entry = /confirmed shows nothing.
        try {
          var och = F.consentMode(country);
          var again = data.phone && ((och === 'sms' && !offersYes) || (och === 'whatsapp' && !waYes));
          if (again) {
            sessionStorage.setItem('pns_optin', JSON.stringify({ email: data.email, phone: data.phone, cc: data.phone_country, ch: och, internal: !!data.internal, at: Date.now(),
              ticked: { sms: smsYes, sms_offers: offersYes, whatsapp: waYes } }));
          } else sessionStorage.removeItem('pns_optin');
        } catch (x) {}
        var wait = 0;
        if (window.fbq && !data.internal) { // as live: browser copy on every sign-up, same event id as the server copy
          try { window.pnsFbq && window.pnsFbq('CompleteRegistration', { content_name: 'pns2027' }, data.meta_event_id); } catch (x) {}
          wait = 350; // let the pixel request leave before the page changes
        }
        // The person's first ad ($set_once, kept for ever) and latest ad ($set) live on the PostHog person as well; GHL holds
        // the same. They go in with the identify, and 'registered' is captured AFTER it so the event is the person's, not
        // the anonymous device's (person_profiles 'identified_only' ignores person properties on anonymous events).
        var firstAd = {}, latestAd = {};
        Object.keys(AD_PROPS).forEach(function (k) { firstAd['first_' + k] = AD_PROPS[k]; latestAd['latest_' + k] = AD_PROPS[k]; });
        var hasAd = Object.keys(firstAd).length > 0;
        var regProps = { utm_source: attr.utm_source || '', utm_medium: attr.utm_medium || '', utm_campaign: attr.utm_campaign || '', utm_content: attr.utm_content || '',
          utm_id: attr.utm_id || '', ad_id: attr.ad_id || '', adset_id: attr.adset_id || '', placement: attr.placement || '', sms: !!reg.sms };
        var fired = false;
        var fire = function () { if (fired) return; fired = true; window.pnsTrack && window.pnsTrack('registered', hasAd ? Object.assign({ $set_once: firstAd, $set: latestAd }, regProps) : regProps); };
        phIdentify(reg.email, hasAd ? latestAd : null, hasAd ? firstAd : null).then(fire, fire);
        setTimeout(fire, 250); // hashing is instant; this only guards a browser without crypto.subtle
        wait = Math.max(wait, 350); // let identify + registered leave before the page changes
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
    // Live countdown to Night 1 (Charles, Dec 24). Once Night 1 has started: "Live now" + a link to /live.
    var cd = $('#ty-cd');
    if (cd && (C.sessions || []).length) {
      var t1 = new Date(C.sessions[0]).getTime(), cells = {};
      ['d', 'h', 'm', 's'].forEach(function (k) { cells[k] = $('[data-cd="' + k + '"]', cd); });
      var two = function (n) { return (n < 10 ? '0' : '') + n; };
      var tick = function () {
        var left = t1 - Date.now();
        if (left <= 0) {
          cd.classList.add('is-live');
          $('.ty-cd-label', cd).innerHTML = 'We\u2019re live. <a href="/live">Watch here</a>';
          $('.ty-cd-tiles', cd).hidden = true;
          return;
        }
        var sec = Math.floor(left / 1000);
        cells.d.textContent = Math.floor(sec / 86400);
        cells.h.textContent = two(Math.floor(sec % 86400 / 3600));
        cells.m.textContent = two(Math.floor(sec % 3600 / 60));
        cells.s.textContent = two(sec % 60);
        if (left < 3600e3) cd.classList.add('soon');
        setTimeout(tick, 1000 - (Date.now() % 1000));
      };
      tick();
    }
    var vip = new URLSearchParams(location.search).get('vip') === '1';
    $$('[data-vip]').forEach(function (el) { el.hidden = !vip; });
    $$('[data-ga]').forEach(function (el) { el.hidden = vip; });
    // Her thank-you video (free seat only): V-09, or V-11's fallback ending while the score is off.
    var tyId = C.scoreUrl ? C.tyVslWistiaId : (C.tyVslFallbackWistiaId || C.tyVslWistiaId);
    var tyBox = $('#ty-vsl');
    if (tyBox && !vip && tyId) { tyBox.hidden = false; wistia($('.vsl', tyBox), tyId); }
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
    // Which boxes (Charles via Viktor, Dec 30): reminders already ticked on the form -> the OFFERS box only; nothing ticked ->
    // reminders + offers; non-US -> WhatsApp. Known from `ticked`, saved by the form in this tab; an old entry without it
    // counts as "nothing ticked" (both boxes, each still optional). At least one ticked to send.
    var remindersDone = !!(o.ticked && o.ticked.sms);
    var chans = o.ch === 'sms' ? (remindersDone ? ['sms_offers'] : ['sms', 'sms_offers']) : ['whatsapp'];
    var headKey = o.ch === 'sms' && remindersDone ? 'sms_offers' : o.ch;
    var wraps = chans.map(function (ch) { return $('[data-channel="' + ch + '"]', form); }).filter(Boolean);
    var inputs = wraps.map(function (w) { return $('input[type="checkbox"]', w); });
    $$('[data-ch]', box).forEach(function (el) { el.hidden = el.getAttribute('data-ch') !== headKey; });
    $$('.optin', form).forEach(function (w) { w.hidden = wraps.indexOf(w) === -1; $('input[type="checkbox"]', w).checked = false; });
    var m = /^\+1(\d{3})(\d{3})(\d{4})$/.exec(o.phone);
    $('[data-fill="optin-phone"]', box).textContent = m ? '+1 (' + m[1] + ') ' + m[2] + '-' + m[3] : o.phone;
    box.hidden = false;
    window.addEventListener('pageshow', function (ev) { if (ev.persisted) inputs.forEach(function (i) { i.checked = false; }); }); // never comes back ticked

    var sending = false;
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      if (sending) return;
      errEl.textContent = '';
      var on = wraps.filter(function (w, i) { return inputs[i].checked; });
      if (!on.length) { errEl.textContent = 'Tick a box to get the messages.'; return; }
      sending = true;
      btn.disabled = true;
      btn.textContent = 'Saving...';
      var now = new Date().toISOString();
      var data = { event: 'messaging_optin', email: o.email, phone: o.phone, phone_country: o.cc, page_url: location.origin + location.pathname,
        internal: !!o.internal, company: (form.pns_hp && form.pns_hp.value) || '' };
      on.forEach(function (wrap) {
        var ch = wrap.getAttribute('data-channel');
        data[ch + '_consent'] = true;
        data[ch + '_consent_at'] = now;
        data[ch + '_consent_version'] = wrap.getAttribute('data-consent-version') || '';
        data[ch + '_consent_text'] = clean($('label', wrap).textContent);
      });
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
        done.textContent = o.ch === 'whatsapp'
          ? "Done. We'll message you on WhatsApp before each night. Reply STOP at any time to end them."
          : data.sms_consent ? "Done. We'll text you before each night. Reply STOP at any time to end them."
          : "Done. We'll text you our offers. Reply STOP at any time to end them.";
        done.hidden = false;
        if (data.sms_consent && reg.email) { reg.sms = true; saveReg(reg); }
      });
    });
  }

  // Meta Purchase ($47) on /confirmed?vip=1: browser copy ONLY when the redirect carries a payment id (then it dedups with the
  // server copy). Otherwise the Whop webhook's CAPI Purchase alone counts the sale.
  function trackVipPurchase(reg) {
    if (!window.fbq || window.PNS_INTERNAL) return;
    var qs = new URLSearchParams(location.search);
    var pid = '';
    (C.purchaseIdParams || []).some(function (k) { pid = qs.get(k) || ''; return !!pid; });
    // No payment id in the URL (Whop's redirect carries none today) = don't fire: the server's CAPI Purchase (event_id
    // vip_<payment id>, from the Whop webhook) is the one Meta counts, and a browser copy with a different ID would double it.
    if (!pid) return;
    var id = 'vip_' + pid;
    var key = 'pns_vip_purchase_' + id;
    try { if (localStorage.getItem(key)) return; localStorage.setItem(key, String(Date.now())); } catch (e) {}
    try { window.pnsFbq && window.pnsFbq('Purchase', { value: C.vipPrice, currency: 'USD', content_name: 'pns2027_vip' }, id.slice(0, 99)); } catch (e) {}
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
    // No VIP video yet: hide the box rather than show "Video coming" to a buyer.
    if (C.vipVslWistiaId) wistia($('#vip-vsl'), C.vipVslWistiaId); else { if ($('#vip-vsl')) $('#vip-vsl').hidden = true; if ($('.vip-lead')) $('.vip-lead').hidden = true; }
    var handoff = '#r=' + b64url(JSON.stringify(reg));
    $$('[data-vip-decline]').forEach(function (a) { a.href = '/confirmed' + handoff; a.addEventListener('click', function () { window.pnsTrack && window.pnsTrack('vip_decline', { where: a.getAttribute('data-vip-decline') }); }); });
    window.pnsTrack && window.pnsTrack('vip_offer_seen');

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
        window.pnsTrack && window.pnsTrack('vip_buy_click', { where: a.getAttribute('data-vip-buy') });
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
    var S = null;                                  // the switchboard state (/api/live); null until the first answer
    var ses = (C.sessions || []).map(function (t) { return new Date(t).getTime(); });
    var BEFORE = 15 * 60e3, AFTER = 4 * 3600e3;     // auto mode: the video shows from 15 min before 6 PM to 4 h after
    var reg = readReg() || {};
    var shown = { video: '', chat: '', buy: '', work: '' };
    var day = function (t) { return new Date(t - 6 * 3600e3).toISOString().slice(0, 10); };
    function nightIndex(now) {                     // tonight by the Central date, else the next night, else the last
      var k = -1;
      ses.forEach(function (t, j) { if (day(t) === day(now)) k = j; });
      if (k < 0) ses.forEach(function (t, j) { if (k < 0 && t > now) k = j; });
      return k < 0 ? ses.length - 1 : k;
    }
    function inWindow(now) { return ses.some(function (t) { return now >= t - BEFORE && now <= t + AFTER; }); }
    function videoId() { return (S && S.video) || C.liveYoutubeId || ''; }
    // ?demo=live (previews only, never on preparednotscared.org): this device sees the live view now, whatever the time.
    var demo = /[?&]demo=live\b/.test(location.search) && !/(^|\.)preparednotscared\.org$/.test(location.hostname);
    function videoOn(now) {
      var id = videoId(), mode = (S && S.mode) || 'auto';
      if (demo && id) return true;
      if (!id || mode === 'off') return false;
      return mode === 'on' || inWindow(now) || (!S && !!C.liveYoutubeId);
    }
    function two(n) { return (n < 10 ? '0' : '') + n; }
    // A dropped button: its slot opens smoothly (no jump), then the button settles in. Off = closed and inert.
    function setBtn(box, b, sigKey, extra) {
      var a = $('a', box), lbl = $('.lbl', a) || a, sig = b ? b.url + '|' + b.label + '|' + (extra || '') : '';
      if (sig === shown[sigKey]) return false;
      var was = !!shown[sigKey];
      shown[sigKey] = sig;
      if (!b) { if (sigKey === 'buy') floatOn(false); box.classList.remove('is-on'); box.setAttribute('inert', ''); box.setAttribute('aria-hidden', 'true'); return false; }
      a.href = sigKey === 'buy' ? checkoutUrl(b.url, reg.email) : b.url;
      lbl.textContent = b.label || a.getAttribute('data-default') || lbl.textContent;
      box.removeAttribute('inert'); box.removeAttribute('aria-hidden');
      box.classList.add('is-on');
      if (sigKey === 'buy') { var fl = $('.lv-float a'); if (fl) { fl.href = a.href; fl.textContent = lbl.textContent; } }
      if (!was) { box.classList.remove('pop'); void box.offsetWidth; box.classList.add('pop'); }
      return true;
    }
    function render() {
      var now = Date.now(), on = videoOn(now), id = on ? videoId() : '';
      // the video (and the holding page when it's off)
      if (id !== shown.video) {
        shown.video = id;
        $$('[data-live="holding"]').forEach(function (el) { el.hidden = !!id; });
        $$('[data-live="on"]').forEach(function (el) { el.hidden = !id; });
        var box = $('#live-video');
        box.hidden = !id;
        $('.vsl', box).innerHTML = id ? '<iframe src="https://www.youtube-nocookie.com/embed/' + encodeURIComponent(id) + '?rel=0&playsinline=1&autoplay=1" title="Prepared, Not Scared 2027, live" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe>' : '';
        if (id) {
          var k = nightIndex(now), lbl = $('[data-fill="night-label"]');
          if (lbl && k >= 0) lbl.textContent = 'Night ' + (k + 1) + ' \u00b7 ' + ((C.nightTitles || [])[k] || '');
          $('.yt-alt a').href = 'https://www.youtube.com/watch?v=' + encodeURIComponent(id);
          window.pnsTrack && pnsTrack('live_video_on', { night: k + 1 });
        } else {
          $$('[data-live="holding"]').forEach(function (el) { el.hidden = false; });
        }
        $('#live-ask').hidden = !id;
      }
      if (!id) {                                   // countdown to the next night, or the replays once all four are over
        var next = ses.filter(function (t) { return t > now; })[0], cd = $('.live-countdown');
        cd.hidden = !next;
        if (next) {
          var left = Math.max(0, Math.floor((next - now) / 1000)), parts = { d: Math.floor(left / 86400), h: Math.floor(left % 86400 / 3600), m: Math.floor(left % 3600 / 60), s: left % 60 };
          Object.keys(parts).forEach(function (k) { var el = $('[data-cd="' + k + '"]'); if (el) { var v = two(parts[k]); if (el.textContent !== v) el.textContent = v; } });
          var cl = $('[data-fill="cd-label"]'), ni = ses.indexOf(next);
          if (cl) cl.textContent = (ni === 0 ? 'Night 1 starts in' : 'Night ' + (ni + 1) + ' starts in');
          cd.classList.toggle('soon', next - now < 3600e3);
        }
        if (!next && ses.length && now > ses[ses.length - 1] + AFTER) {
          var hl = $('[data-fill="holding-line"]');
          if (hl && !hl.getAttribute('data-done')) { hl.setAttribute('data-done', '1'); hl.innerHTML = 'The four live nights are over. <a href="/replay">Watch the replays here.</a>'; }
          $$('.live-cal').forEach(function (el) { el.hidden = true; });
          document.body.classList.add('lv-ended');
        }
      }
      // YouTube live chat beside the video: wide screens only (YouTube doesn't allow it on phones)
      var chatId = id && S && S.chat && window.matchMedia('(min-width: 1100px)').matches ? id : '';
      if (chatId !== shown.chat) {
        shown.chat = chatId;
        var ch = $('#live-chat');
        ch.hidden = !chatId;
        ch.innerHTML = chatId ? '<iframe src="https://www.youtube.com/live_chat?v=' + encodeURIComponent(chatId) + '&embed_domain=' + encodeURIComponent(location.hostname) + '" title="Live chat"></iframe>' : '';
        $('.lv-stage').classList.toggle('has-chat', !!chatId);
      }
      // the notice
      var al = $('#live-alert'), msg = (S && S.alert) || '';
      if (msg && al.textContent !== msg) { al.textContent = msg; al.classList.remove('pop'); void al.offsetWidth; al.classList.add('pop'); }
      al.hidden = !msg;
      // the offer button (optionally from a set time) and the workbook button
      var b = S && S.buy, buyOn = b && b.on && b.url && (!b.at || now >= Date.parse(b.at)) ? b : null;
      if (!buyOn && !S && C.liveBuyUrl) buyOn = { url: C.liveBuyUrl, label: C.liveBuyLabel };
      var buyBox = $('#live-buy'), line = $('.live-line', buyBox), note = buyOn && S ? S.note || '' : '';
      if (setBtn(buyBox, buyOn, 'buy', note)) window.pnsTrack && pnsTrack('live_buy_shown', { label: $('a', buyBox).textContent });
      line.textContent = note; line.hidden = !note;
      var w = S && S.work && S.work.on && S.work.url ? S.work : null;
      setBtn($('#live-work'), w, 'work');
    }
    // Phones: the floating copy of the offer shows only while the real one is scrolled out of view (above the screen).
    var flt = $('.lv-float');
    function floatOn(on) { if (!flt) return; document.body.classList.toggle('lv-float-on', on); if (on) { flt.removeAttribute('inert'); flt.removeAttribute('aria-hidden'); } else { flt.setAttribute('inert', ''); flt.setAttribute('aria-hidden', 'true'); } }
    if (flt && 'IntersectionObserver' in window) {
      new IntersectionObserver(function (es) {
        var e = es[0], box = $('#live-buy');
        floatOn(box.classList.contains('is-on') && !e.isIntersecting && e.boundingClientRect.top < 260);
      }, { rootMargin: '-240px 0px 0px 0px' }).observe($('#live-buy .lv-btn'));
      $('.lv-float a').addEventListener('click', function () { window.pnsTrack && pnsTrack('live_buy_click', { label: this.textContent, where: 'float' }); });
    }
    $('#live-buy a').addEventListener('click', function () { window.pnsTrack && pnsTrack('live_buy_click', { label: this.textContent }); });
    $('#live-work a').addEventListener('click', function () { window.pnsTrack && pnsTrack('live_workbook_click', {}); });
    // Questions for Dr. Stella
    var ask = $('#live-ask');
    if (reg.first_name) ask.name.value = reg.first_name;
    ask.text.addEventListener('keydown', function (e) { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); ask.requestSubmit ? ask.requestSubmit() : ask.dispatchEvent(new Event('submit')); } });
    $('[data-ask-again]', ask).addEventListener('click', function () { ask.classList.remove('sent'); ask.text.focus(); });
    ask.addEventListener('submit', function (e) {
      e.preventDefault();
      var t = ask.text.value.trim(), m = $('.ask-msg', ask);
      if (t.length < 3) { m.textContent = 'Please type your question first.'; ask.text.focus(); return; }
      var btn = $('button[type=submit]', ask); btn.disabled = true; btn.classList.add('busy'); m.textContent = '';
      fetch('/api/live/question', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: t, name: ask.name.value.trim(), email: reg.email || '', night: String(nightIndex(Date.now()) + 1) }) })
        .then(function (r) { if (!r.ok) throw 0; ask.text.value = ''; m.textContent = ''; ask.classList.add('sent'); window.pnsTrack && pnsTrack('live_question', {}); })
        .catch(function () { m.textContent = "That didn't send. Please try again."; })
        .then(function () { btn.disabled = false; btn.classList.remove('busy'); });
    });
    // "I'm watching": a sample of viewers (S.sample) say so once a minute while the video is on and the tab is open.
    var vid = ''; try { vid = sessionStorage.getItem('pns_vid') || ''; } catch (e) {}
    if (!vid) { vid = Math.random().toString(36).slice(2, 12) + Math.random().toString(36).slice(2, 8); try { sessionStorage.setItem('pns_vid', vid); } catch (e) {} }
    var sampled = null;
    setInterval(function () {
      if (!S || !shown.video || document.hidden) return;
      if (sampled === null) sampled = Math.random() < (S.sample || 0.2);
      if (sampled) fetch('/api/live/beat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ v: vid }) }).catch(function () {});
    }, 60000);
    // The switchboard: checked on load, every ~15 s while the tab is open, and when the tab comes back.
    var POLL = 15000, t = null;
    function check() {
      clearTimeout(t);
      if (document.hidden) return;
      fetch('/api/live', { cache: 'no-cache' }).then(function (r) { return r.ok ? r.json() : null; }).then(function (s) {
        if (s) { S = s; render(); }
      }).catch(function () {}).then(function () { t = setTimeout(check, POLL + Math.random() * 4000); });
    }
    document.addEventListener('visibilitychange', function () { if (!document.hidden) check(); });
    render();
    setInterval(render, 1000);                     // the countdown, the 5:45 PM start and a timed button need no refresh
    check();
  }
  // PostHog: one person = a SHA-256 of their email (never the email itself).
  // Resolves once identify has been called (or straight away when PostHog is off). set / setOnce ride on the identify
  // call: with person_profiles 'identified_only' PostHog drops $set / $set_once sent on an anonymous event, so the
  // person's ad has to go in with (or after) the identify, never before it.
  function phIdentify(email, set, setOnce) {
    return new Promise(function (resolve) {
      try {
        if (!window.posthog || !window.posthog.identify || !email || !window.crypto || !crypto.subtle) return resolve(false);
        crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(email).trim().toLowerCase())).then(function (b) {
          var h = Array.prototype.map.call(new Uint8Array(b), function (x) { return ('0' + x.toString(16)).slice(-2); }).join('');
          window.posthog.identify('e_' + h.slice(0, 32), set || undefined, setOnce || undefined);
          resolve(true);
        }, function () { resolve(false); });
      } catch (e) { resolve(false); }
    });
  }

  // /confirmed: tapping a step's button ticks it (here and in the strip at the top) and, for the calendar, brings the
  // next step up (Google Calendar opens in a new tab, so this page is waiting when they come back). Remembered per tab.
  function initSteps() {
    var KEY = 'pns_steps';
    var done = {}; try { done = JSON.parse(sessionStorage.getItem(KEY) || '{}'); } catch (e) {}
    function mark(k, scroll) {
      done[k] = 1; try { sessionStorage.setItem(KEY, JSON.stringify(done)); } catch (e) {}
      var st = $('[data-step="' + k + '"]'); if (st) st.classList.add('done');
      var ck = $('[data-check="' + k + '"]'); if (ck) ck.classList.add('done');
      if (scroll && st) {
        var next = st.nextElementSibling;
        while (next && next.classList.contains('done')) next = next.nextElementSibling;
        if (next && next.getBoundingClientRect().top > innerHeight * 0.5) setTimeout(function () { next.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 700);
      }
    }
    Object.keys(done).forEach(function (k) { mark(k, false); });
    $$('[data-step-done]').forEach(function (a) {
      a.addEventListener('click', function () { var k = a.getAttribute('data-step-done'); window.pnsTrack && window.pnsTrack('ty_step', { step: k }); mark(k, k === 'cal'); });
    });
  }

  // /replay: one YouTube embed per night as the IDs arrive; after replayEndsAt, the "ended" line only.
  function initReplay() {
    var closed = C.replayEndsAt && Date.now() > Date.parse(C.replayEndsAt) && !/[?&]open=1/.test(location.search);
    $$('[data-replay-open]').forEach(function (el) { el.hidden = !!closed; });
    $$('[data-replay-closed]').forEach(function (el) { el.hidden = !closed; });
    if (closed) return;
    $$('[data-replay]').forEach(function (li) {
      var id = (C.replayYoutubeIds || [])[+li.getAttribute('data-replay')];
      if (!id) return;
      var box = $('.vsl', li); box.hidden = false; $('.rp-soon', li).hidden = true;
      box.innerHTML = '<iframe src="https://www.youtube-nocookie.com/embed/' + encodeURIComponent(id) + '?rel=0&playsinline=1" title="Prepared, Not Scared 2027, replay" allow="accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen loading="lazy"></iframe>';
    });
  }
  // /pack: forwards to the offer (with email + ad tags) once C.packUrl is set; until then the holding page shows.
  function initPack() {
    if (C.packUrl) location.replace(checkoutUrl(C.packUrl, (readReg() || {}).email));
  }

  // =====================================================================
  // Readiness Score v2 (/score): 3 household questions, then Dr. Stella's 30 questions, ONE question per screen (areas asked in D.displayOrder; data
  // stays in her order), then the 8 "About your household" screens (not scored), the gate (only if we don't know her), then
  // the result: her %, band, lowest area + its night, area bars, her priority list, the calendar.
  // Tap an answer = it fills in, then the next screen ~250 ms later. Multi-select screens have a Next button.
  // Every word: /funnel/score-content.js; math: /funnel/score-core.js.
  // =====================================================================
  function initScore() {
    var D = window.PNS_SCORE_DATA, S = window.PNSScore;
    var app = $('#score-app');
    if (!D || !S || !app) return;
    var reg = readReg();
    var areaOf = function (code) { return D.areas.filter(function (a) { return a.code === code; })[0]; };
    // The 38 screens, in the order asked.
    // The 30 scored questions in D.displayOrder, with each household question slotted in at its `at` position
    // (how many scored questions come before it). The first household screen carries the "doesn't change your score" line.
    var HQ = D.household.questions, scored = S.displayQuestions(D), steps = [], firstH = true;
    var slot = function (n) {
      HQ.forEach(function (q) {
        if ((q.at || 0) !== n) return;
        steps.push({ kind: 'h', q: q, line: firstH ? D.household.line : null }); firstH = false;
      });
    };
    slot(0);
    scored.forEach(function (q, k) { steps.push({ kind: 'q', q: q }); slot(k + 1); });
    HQ.forEach(function (q) { if ((q.at || 0) > scored.length) steps.push({ kind: 'h', q: q, line: null }); });
    var TOTAL = steps.length, ADVANCE_MS = 250;
    var i = -1, answers = {}, house = {}, timer = null;
    var sec = { intro: $('#sc-intro', app), q: $('#sc-q', app), gate: $('#sc-gate', app), result: $('#sc-result', app) };
    var prog = $('.sc-progress', app), bar = $('.sc-track span', prog), count = $('.sc-count', prog);
    var nextBtn = $('.sc-next', sec.q), opts = $('.sc-opts', sec.q), head = $('.sc-qtext', sec.q);

    function esc(x) { return String(x).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
    // A string, or {text, draft}: drafts are wrapped so ?marks=1 shows them in yellow.
    function txt(x, draft) {
      var t = typeof x === 'string' ? x : x.text;
      return (draft || (x && x.draft)) ? '<span class="ph-copy">' + esc(t) + '</span>' : esc(t);
    }
    function put(el, x, draft) { if (el) el.innerHTML = txt(x, draft); }
    // One section at a time. During the questions and the gate the page is just the sheet (no footer: body.sc-focus).
    function show(name) {
      Object.keys(sec).forEach(function (k) { sec[k].hidden = k !== name; });
      prog.hidden = name !== 'q';
      document.body.classList.toggle('sc-focus', name === 'q' || name === 'gate');
      document.body.setAttribute('data-sc-view', name);
      // a new screen starts at the top at once (the page's smooth scrolling is for in-page links)
      try { window.scrollTo({ top: 0, left: 0, behavior: 'instant' }); } catch (e) { try { window.scrollTo(0, 0); } catch (e2) {} }
    }

    // ---- Intro ----
    put($('[data-sc="title"]', sec.intro), D.intro.title);
    $('[data-sc="lines"]', sec.intro).innerHTML = D.intro.lines.map(function (l) { return '<p>' + txt(l) + '</p>'; }).join('');
    put($('[data-sc="time"]', sec.intro), D.intro.time);
    var startBtn = $('[data-sc="start"]', sec.intro);
    put(startBtn, D.intro.start);
    startBtn.addEventListener('click', function () { window.pnsTrack && window.pnsTrack('score_started'); i = 0; renderStep(); });
    put($('.sc-back', prog), D.nav.back);
    put($('.sc-back', sec.gate), D.back);

    // ---- One question per screen ----
    function selected(st) {
      if (st.kind === 'q') return typeof answers[st.q.code] === 'number' ? [String(answers[st.q.code])] : [];
      return house[st.q.field] || [];
    }
    function options(st) {
      if (st.kind === 'q') return D.scale.map(function (s) { return { val: String(s.v), label: s.label }; });
      return st.q.options.map(function (o) { return { val: o.code, label: o.label, exclusive: !!o.exclusive }; });
    }
    function refresh(advancing) {
      var st = steps[i], sel = selected(st), max = st.kind === 'h' && st.q.max;
      $$('.sc-opt', opts).forEach(function (b) {
        var on = sel.indexOf(b.getAttribute('data-val')) !== -1;
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
        b.disabled = !!(max && !on && sel.length >= max);
      });
      var multi = st.kind === 'h' && st.q.multi, optional = st.kind === 'h' && st.q.optional;
      // Next: always on multi-select screens (disabled until one is picked); on a single-answer screen only when it is
      // already answered (she came Back) or optional (she may skip it).
      if (advancing) return; // the screen is about to change: leave the Next button as it was (no jump)
      nextBtn.hidden = !(multi || optional || sel.length);
      nextBtn.disabled = multi && !sel.length;
    }
    function renderStep() {
      if (timer) { clearTimeout(timer); timer = null; }
      var st = steps[i], q = st.q, H = D.household;
      bar.style.width = Math.round(100 * (i + 1) / TOTAL) + '%';
      count.textContent = D.nav.question + ' ' + (i + 1) + ' ' + D.nav.of + ' ' + TOTAL;
      $('.sc-area', sec.q).textContent = st.kind === 'q' ? areaOf(q.area).short : H.title;
      put(head, q.text);
      var help = $('.sc-help', sec.q), hint = '';
      if (st.kind === 'h') hint = q.optional ? H.optional : q.multi ? (q.max ? H.pickUpTo : H.pickAll) : '';
      var helpHtml = (st.kind === 'h' && st.line ? '<span class="sc-help-line">' + txt(st.line) + '</span>' : '') + (hint ? '<b>' + esc(hint) + '</b>' : '');
      help.hidden = !helpHtml; help.innerHTML = helpHtml;
      opts.className = 'sc-opts' + (st.kind === 'h' && q.multi ? ' is-multi' : '');
      sec.q.classList.toggle('is-house', st.kind === 'h'); // short questions: no reserved height
      opts.innerHTML = options(st).map(function (o) {
        return '<button type="button" class="sc-opt" data-val="' + esc(o.val) + '"' + (o.exclusive ? ' data-exclusive="1"' : '') + ' aria-pressed="false"><span>' + esc(o.label) + '</span></button>';
      }).join('');
      var last = i === TOTAL - 1;
      put(nextBtn, last ? H.button : D.nav.next);
      refresh();
      show('q');
      try { head.focus({ preventScroll: true }); } catch (e) {}
    }
    opts.addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('.sc-opt') : null;
      if (!b || b.disabled || timer) return;
      var st = steps[i], v = b.getAttribute('data-val');
      if (st.kind === 'q') answers[st.q.code] = Number(v);
      else if (!st.q.multi) house[st.q.field] = [v];
      else {
        var sel = (house[st.q.field] || []).slice();
        if (sel.indexOf(v) !== -1) sel.splice(sel.indexOf(v), 1);
        else if (b.hasAttribute('data-exclusive')) sel = [v];
        else {
          var excl = st.q.options.filter(function (o) { return o.exclusive; }).map(function (o) { return o.code; });
          sel = sel.filter(function (x) { return excl.indexOf(x) === -1; });
          if (!st.q.max || sel.length < st.q.max) sel.push(v);
        }
        house[st.q.field] = sel;
        refresh();
        return;
      }
      // single answer: show it filled in, then move on
      refresh(true);
      timer = setTimeout(function () { timer = null; forward(); }, ADVANCE_MS);
    });
    function complete(st) { return (st.kind === 'h' && st.q.optional) || selected(st).length > 0; }
    function forward() {
      if (!complete(steps[i])) return;
      if (i < TOTAL - 1) { i++; return renderStep(); }
      if (reg.email) return finish();
      renderGate();
    }
    nextBtn.addEventListener('click', function () { if (!timer) forward(); });
    $('.sc-back', prog).addEventListener('click', function (e) {
      e.preventDefault();
      if (timer) { clearTimeout(timer); timer = null; }
      if (i <= 0) { i = -1; show('intro'); try { startBtn.focus({ preventScroll: true }); } catch (e2) {} return; }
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
      try { $('[data-sc="gate-title"]', sec.gate).focus({ preventScroll: true }); } catch (e) {}
    }
    $('.sc-back', sec.gate).addEventListener('click', function (e) { e.preventDefault(); i = TOTAL - 1; renderStep(); });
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
    // Shown only to the same email and the same score version; nothing is re-sent on a revisit.
    var KEEP_KEY = 'pns_score', KEEP_DAYS = 120;
    function remember() {
      try { localStorage.setItem(KEEP_KEY, JSON.stringify({ v: D.version, email: reg.email, answers: answers, house: house, at: Date.now() })); } catch (e) {}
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
    // The post to the register function: the spec's GHL field names (pns_rs_*), all in HER order (D.questions, D.areas),
    // whatever order the questions were asked in. The server recomputes every number from pns_rs_answers and refuses
    // a post whose numbers don't match.
    function save(res) {
      var data = {
        event: 'score_completed', email: reg.email, first_name: reg.first_name || '',
        pns_rs_version: D.version, pns_rs_pct: res.pct, pns_rs_band: res.band,
        pns_rs_lowest_area: res.lowest, pns_rs_night: res.night, pns_rs_priority_count: res.priorityCount,
        pns_rs_answers: S.answerString(answers, D), pns_rs_at: new Date().toISOString(),
        internal: !!window.PNS_INTERNAL, company: '',
      };
      res.areas.forEach(function (a, k) { data['pns_rs_area_' + (k + 1)] = a.pct; });
      D.household.questions.forEach(function (q) { data['pns_rs_' + q.field] = (house[q.field] || []).join(','); });
      try {
        fetch('/.netlify/functions/register', { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) }).catch(function () {});
      } catch (e) {}
      // Netlify Forms backup copy (form "readiness-score")
      var nf = new URLSearchParams();
      nf.set('form-name', 'readiness-score');
      Object.keys(data).forEach(function (k) { if (k !== 'event') nf.set(k, data[k] === true ? 'true' : data[k] === false ? 'false' : String(data[k])); });
      try { fetch('/', { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: nf.toString() }).catch(function () {}); } catch (e) {}
      // Pixel: the event name only. No answers, no band, no area (nothing she told us goes to Meta).
      if (window.pnsFbq) { try { window.pnsFbq('ReadinessScoreCompleted', null, null, true); } catch (e) {} }
      window.pnsTrack && window.pnsTrack('score_completed', { band: res.band, pct: res.pct });
    }
    function fill(t, o) { return t.replace(/\{(\w+)\}/g, function (m, k) { return o[k] != null ? o[k] : m; }); }
    function renderResult(res) {
      var band = D.bands.filter(function (b) { return b.code === res.band; })[0];
      var R = D.result;
      var lowest = areaOf(res.lowest);
      var h = '';
      h += '<div class="sc-hero"><p class="sc-eyebrow">' + txt(R.eyebrow) + '</p>';
      h += '<h1 class="sc-pct" tabindex="-1">' + res.pct + '%</h1>';
      h += '<p class="sc-band"><span class="k">' + esc(band.name) + '</span></p>';
      h += '<p class="sc-msg">' + esc(band.message) + '</p>';
      h += '<p class="sc-lowest">' + esc(R.lowest[0]) + '<b>' + esc(lowest.name) + '</b>' + esc(R.lowest[1]) + lowest.night + esc(R.lowest[2]) + '</p></div>';
      // Her clip for this band (V-13/14/15), when it exists
      var clipId = (C.scoreResultWistiaIds || {})[res.band];
      if (clipId) h += '<div class="sc-clip"><p class="sc-clip-line">' + txt(R.clipLine || 'A word from Dr. Stella about your score.') + '</p><div class="vsl" data-clip></div></div>';
      // the one big button, after her priority list ("In four nights..." leads into it)
      var cal = '<div class="sc-cal"><h2>' + txt(R.seeYou) + '</h2><p>' + txt(R.calendarLine) + '</p>'
        + '<a class="btn btn-block" data-cal="google" href="#">' + txt(R.calendarButton) + '</a>'
        + '<p class="cal-alt"><a data-cal="ics" href="/prepared-not-scared-2027.ics">' + txt(R.calendarAlt) + '</a></p></div>';
      // Bars in the order the areas were asked (Charles: faith later, not first); her names. Data order is untouched.
      var shown = res.areas.slice();
      if (D.displayOrder) shown.sort(function (x, y) { return D.displayOrder.indexOf(D.areas[x.index].code) - D.displayOrder.indexOf(D.areas[y.index].code); });
      h += '<section class="sc-block"><h2>' + txt(R.byArea) + '</h2><ul class="sc-bars">' + shown.map(function (a) {
        return '<li' + (a.low ? ' class="is-low"' : '') + '><div class="sc-bar-head"><span>' + esc(D.areas[a.index].name) + '</span><b>' + a.pct + '%</b></div>'
          + '<div class="sc-bar"><i style="width:' + a.pct + '%"></i></div></li>';
      }).join('') + '</ul></section>';
      // Her priority list: her sort (gaps first, lowest %, most gaps). Areas with gaps as cards; clear areas as short rows.
      var intro = res.priorityCount
        ? fill(R.introGaps, { count: res.priorityCount, items: res.priorityCount === 1 ? 'item' : 'items', areas: res.gapAreas, total: D.areas.length })
        : R.introNone;
      h += '<section class="sc-block"><h2>' + txt(R.next) + '</h2><p class="sc-intro-line">' + esc(intro) + '</p><ol class="sc-focus">' + res.sorted.map(function (a, k) {
        var head = '<div class="sc-card-head"><span class="sc-rank">' + (k < 9 ? '0' : '') + (k + 1) + '</span>'
          + '<span class="sc-card-area">' + esc(D.areas[a.index].name) + '</span><span class="sc-card-pct">' + a.pct + '%</span></div>';
        if (!a.gaps.length) return '<li class="sc-card is-clear">' + head + '<p class="sc-clear">' + esc(R.clear) + '</p></li>';
        return '<li class="sc-card">' + head + '<ul class="sc-gaps">' + a.gaps.map(function (c) {
          var q = D.questions.filter(function (x) { return x.code === c; })[0];
          var v = Number(answers[c]);
          return '<li><span class="sc-tag ' + (v === 0 ? 'is-none' : 'is-started') + '">' + esc(D.gapStatus[v]) + '</span><span class="sc-gq">' + esc(q.text) + '</span></li>';
        }).join('') + '</ul></li>';
      }).join('') + '</ol>';
      if (res.priorityCount) h += '<p class="sc-promise">' + txt(R.plan) + '</p>';
      h += '</section>';
      h += cal;
      h += '<p class="sc-retake"><a href="#" data-sc="retake">' + txt(R.retake) + '</a></p>';
      sec.result.innerHTML = h;
      if (clipId) wistia($('[data-clip]', sec.result), clipId);
      fillCalendar(sec.result, false);
      $('[data-sc="retake"]', sec.result).addEventListener('click', function (e) {
        e.preventDefault();
        answers = {}; house = {}; i = -1; show('intro');
      });
      show('result');
      try { $('.sc-pct', sec.result).focus({ preventScroll: true }); } catch (e) {}
    }

    var kept = recall();
    if (kept) { answers = kept.answers; house = kept.house || {}; i = TOTAL - 1; renderResult(S.compute(answers, D)); }
    else show('intro');
  }
})();
