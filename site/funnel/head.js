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

  // 4) Meta pixel (dataset on Dr. Stella's ad account)
  if (C.metaPixelId && !internal) {
    /* eslint-disable */
    !function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');
    /* eslint-enable */
    window.fbq('init', C.metaPixelId);
    window.fbq('track', 'PageView');
  }
})();
