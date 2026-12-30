// Runs in <head> on every funnel page, right after config.js and before the page paints.
// 1) ?internal=1 / ?internal=0: team browsers opt out of the Meta pixel (and the server skips Meta CAPI).
// 2) Placeholder highlight (config.showCopyMarks).
// 3) Headline A/B arm: ?hero= override -> cookie -> localStorage -> config.heroTest ? random 50/50 : control.
//    Sets <html data-hero="control|variant"> so CSS shows one arm with no flicker (OOK pattern).
// 4) Meta pixel base code + PageView, only when config.metaPixelId is set and the browser isn't internal.
(function () {
  'use strict';
  var C = window.PNS_CONFIG || {};
  var html = document.documentElement;
  var qs;
  try { qs = new URLSearchParams(location.search); } catch (e) { qs = { get: function () { return null; } }; }

  // 0) PRIVACY, before anything else loads: the page hand-off fragment (#r=<base64 of first name + email + sms flag> from our
  //    pages and the confirmation email, #e=<email>&n=<name> from GHL emails) must never reach an analytics tool. It is read
  //    into window.PNS_HANDOFF for funnel.js and removed from the address here, BEFORE the Meta pixel's PageView and
  //    PostHog's first page view run (Dec 25: PostHog had stored /vip#r=... addresses). Plain anchors (#register) stay.
  var HANDOFF = '';
  try {
    var h = location.hash || '';
    if (/(^#|&)(r|e|n)=/.test(h)) { HANDOFF = h; history.replaceState(history.state, '', location.pathname + location.search); }
  } catch (e) { HANDOFF = ''; }
  window.PNS_HANDOFF = HANDOFF;
  // 0b) ManyChat (Dr. Stella's Instagram DM auto-reply) sends ?mcp_token=<subscriber token>, which identifies the person.
  //     Remember it was there (funnel.js counts the visit as source manychat / medium dm) and remove ONLY that parameter
  //     from the address before the trackers load. Every other query parameter stays.
  //     Before it goes, ONLY the ManyChat page id is read from it (token = base64url JSON {pid, sid, ...} '.' signature);
  //     the subscriber part is never kept. funnel.js maps the page id to a campaign (5087728 = Dr. Stella's page).
  var MCP = false;
  try {
    if (/[?&]mcp_token=/.test(location.search)) {
      MCP = { pid: '' };
      try {
        var tok = new URLSearchParams(location.search).get('mcp_token') || '';
        var seg = tok.split('.')[0].replace(/-/g, '+').replace(/_/g, '/');
        var pid = JSON.parse(atob(seg + '==='.slice(0, (4 - seg.length % 4) % 4))).pid;
        if (pid != null && /^[0-9]{1,20}$/.test(String(pid))) MCP.pid = String(pid);
      } catch (e2) { /* unreadable token: still a ManyChat visit, page unknown */ }
      var u = new URL(location.href); u.searchParams.delete('mcp_token');
      history.replaceState(history.state, '', u.pathname + u.search + u.hash);
    }
  } catch (e) { MCP = false; }
  window.PNS_MCP = MCP;
  // Belt and braces for PostHog: whatever the URL looked like, nothing after '#' and no mcp_token is ever sent.
  var noFrag = function (v) { return typeof v === 'string' ? v.replace(/#.*$/, '').replace(/([?&])mcp_token=[^&#]*(&|$)/, function (m, a, b) { return b ? a : ''; }) : v; };
  var URL_PROPS = ['$current_url', '$referrer', '$initial_current_url', '$initial_referrer', '$pathname'];
  window.pnsSanitize = function (props) {
    if (!props || typeof props !== 'object') return props;
    URL_PROPS.forEach(function (k) { if (k in props) props[k] = noFrag(props[k]); });
    ['$set', '$set_once'].forEach(function (g) { if (props[g] && typeof props[g] === 'object') URL_PROPS.forEach(function (k) { if (k in props[g]) props[g][k] = noFrag(props[g][k]); }); });
    return props;
  };

  // 1) Internal traffic flag
  var internal = false;
  try {
    if (qs.get('internal') === '1') localStorage.setItem('pns_internal', '1');
    if (qs.get('internal') === '0') localStorage.removeItem('pns_internal');
    internal = localStorage.getItem('pns_internal') === '1';
  } catch (e) { internal = qs.get('internal') === '1'; }
  window.PNS_INTERNAL = internal;

  // 2) Copy marks
  if (C.showCopyMarks || qs.get('marks') === '1') html.classList.add('copy-marks');

  // 3) Headline arm
  var ARMS = ['control', 'variant'];
  var arm = '';
  var forced = qs.get('hero');
  var readCookie = function () { var m = document.cookie.match(/(?:^|; )pns_hero=([^;]*)/); return m ? m[1] : ''; };
  if (ARMS.indexOf(forced) !== -1) arm = forced;
  else if (C.heroTest) {
    arm = readCookie();
    if (ARMS.indexOf(arm) === -1) { try { arm = localStorage.getItem('pns_hero') || ''; } catch (e) { arm = ''; } }
    if (ARMS.indexOf(arm) === -1) arm = Math.random() < 0.5 ? 'control' : 'variant';
  } else arm = 'control';
  if (forced || C.heroTest) {
    try { document.cookie = 'pns_hero=' + arm + '; path=/; max-age=' + 60 * 864e2 + '; SameSite=Lax'; } catch (e) {}
    try { localStorage.setItem('pns_hero', arm); } catch (e) {}
  }
  html.setAttribute('data-hero', arm);
  window.PNS_HERO = arm;

  // 4) Meta pixels: Dr. Stella's dataset (metaPixelId) and the Goshen one (metaPixelId2) when set. Per Viktor (Dec 24):
  //    every event goes to EACH dataset with fbq('trackSingle', id, ...), never plain fbq('track'). window.pnsFbq(name,
  //    params, eventID, custom) does that loop; funnel.js uses it. Each dataset's CAPI copy carries the same event ID.
  var PIXELS = [C.metaPixelId, C.metaPixelId2].filter(function (x) { return !!x; });
  window.pnsFbq = function (name, params, eventID, custom) {
    if (!window.fbq || internal) return;
    PIXELS.forEach(function (id) {
      try { window.fbq(custom ? 'trackSingleCustom' : 'trackSingle', id, name, params || {}, eventID ? { eventID: eventID } : undefined); } catch (e) {}
    });
  };
  if (PIXELS.length && !internal && !window.PNS_NO_META) { // PNS_NO_META: /sms, which never had a pixel (set before this file)
    /* eslint-disable */
    !function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');
    /* eslint-enable */
    PIXELS.forEach(function (id) { window.fbq('init', id); });
    window.pnsFbq('PageView');
  }

  // 5) PostHog (product analytics: page views, funnel steps, session replay). Only when config.posthogKey is set.
  //    Internal browsers are tagged (internal=true), not dropped, so we can filter them out. No raw email or phone is sent:
  //    people are identified by a hash of the email (funnel.js), so PostHog can join the steps of one person.
  window.pnsTrack = function (name, props) { try { if (window.posthog && window.posthog.capture) window.posthog.capture(name, props || {}); } catch (e) {} };
  if (C.posthogKey) {
    !function(t,e){var o,n,p,r;e.__SV||(window.posthog=e,e._i=[],e.init=function(i,s,a){function g(t,e){var o=e.split(".");2==o.length&&(t=t[o[0]],e=o[1]),t[e]=function(){t.push([e].concat(Array.prototype.slice.call(arguments,0)))}}(p=t.createElement("script")).type="text/javascript",p.crossOrigin="anonymous",p.async=!0,p.src=s.api_host.replace(".i.posthog.com","-assets.i.posthog.com")+"/static/array.js",(r=t.getElementsByTagName("script")[0]).parentNode.insertBefore(p,r);var u=e;for(void 0!==a?u=e[a]=[]:a="posthog",u.people=u.people||[],u.toString=function(t){var e="posthog";return"posthog"!==a&&(e+="."+a),t||(e+=" (stub)"),e},u.people.toString=function(){return u.toString(1)+".people (stub)"},o="init capture register register_once unregister identify alias reset opt_in_capturing opt_out_capturing has_opted_out_capturing get_distinct_id getFeatureFlag isFeatureEnabled onFeatureFlags reloadFeatureFlags group setPersonProperties".split(" "),n=0;n<o.length;n++)g(u,o[n]);e._i.push([i,s,a])},e.__SV=1)}(document,window.posthog||[]);
    window.posthog.init(C.posthogKey, { api_host: C.posthogHost || 'https://us.i.posthog.com', person_profiles: 'identified_only', capture_pageview: true, capture_pageleave: true,
      sanitize_properties: function (props) { return window.pnsSanitize(props); },
      before_send: function (ev) { if (ev && ev.properties) window.pnsSanitize(ev.properties); return ev; } });
    window.posthog.register({ project: 'pns2027', internal: internal, hero_arm: arm, path: location.pathname });
  }
})();
