// Where we are in the event week, shared by the pages (window.PNSWhen) and the register function (require).
// Viktor, Dec 24: sign-ups keep coming all week, so the pages must say which night is next and what a late
// joiner missed, then switch to the replays once Night 4 is over. Everything here is date-driven from
// config.sessions (6 PM Central each night) and sessionMinutes; nothing is hand-flipped on the night.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PNSWhen = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var TZ = 'America/Chicago';
  var fmt;
  try { fmt = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }); } catch (e) { fmt = null; }
  // Calendar date in Central ("2027-01-20") for a time in ms; the -06:00 fallback is exact for January (CST).
  function centralDay(ms) {
    if (fmt) { var s = fmt.format(new Date(ms)); if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s; }
    return new Date(ms - 6 * 3600e3).toISOString().slice(0, 10);
  }
  function dayOffset(fromMs, toMs) {              // whole Central days from one calendar date to another
    var a = Date.parse(centralDay(fromMs) + 'T12:00:00Z'), b = Date.parse(centralDay(toMs) + 'T12:00:00Z');
    return Math.round((b - a) / 86400e3);
  }

  // phase(config, nowMs) ->
  //   { phase: 'before' | 'week' | 'after', next: 0..3 or -1, nextStart, nextEnd, liveNow, missed, rel, replayOpen }
  //   before: nothing has happened yet (up to the start of Night 1).  week: Night 1 has started and Night 4 hasn't ended.
  //   after: Night 4 is over (its start + sessionMinutes).  next = the night that is live now or comes next;
  //   missed = nights fully over; rel = 'live' | 'tonight' | 'tomorrow' | 'later' for the next night.
  function phase(C, now) {
    var ses = (C.sessions || []).map(function (t) { return Date.parse(t); }).filter(function (t) { return !isNaN(t); }).sort(function (a, b) { return a - b; });
    var mins = C.sessionMinutes > 0 ? C.sessionMinutes : 90;
    var out = { phase: 'before', next: -1, nextStart: 0, nextEnd: 0, liveNow: false, missed: 0, rel: 'later', total: ses.length,
      replayOpen: !C.replayEndsAt || isNaN(Date.parse(C.replayEndsAt)) || now <= Date.parse(C.replayEndsAt) };
    if (!ses.length) return out;
    var k = -1;
    for (var i = 0; i < ses.length; i++) { if (now < ses[i] + mins * 60e3) { k = i; break; } }
    if (k < 0) { out.phase = 'after'; out.missed = ses.length; return out; }
    out.next = k; out.nextStart = ses[k]; out.nextEnd = ses[k] + mins * 60e3; out.missed = k;
    out.liveNow = now >= ses[k];
    out.phase = now >= ses[0] ? 'week' : 'before';
    var d = dayOffset(now, ses[k]);
    out.rel = out.liveNow ? 'live' : d === 0 ? 'tonight' : d === 1 ? 'tomorrow' : 'later';
    return out;
  }

  // The GHL tag for a sign-up at this moment: none before Night 1, pns2027-late-n2..n4 during the week (the night she
  // joins for), pns2027-after-live once the nights are over. Lets the CRM send "Night 2 is tonight" instead of "see you Jan 19".
  function joinTag(C, now) {
    var p = phase(C, now);
    if (p.phase === 'before') return '';
    if (p.phase === 'after') return 'pns2027-after-live';
    return 'pns2027-late-n' + (p.next + 1);
  }

  // Fake clock for testing (Viktor: "test with a fake clock"). ?now=2027-01-20T19:00:00-06:00 sets it for this tab
  // (sessionStorage, so it follows the visitor from / to /confirmed), ?now=real clears it. Honoured only for internal
  // browsers (?internal=1) and off the live domain, so no visitor can ever see a shifted page by accident. The fake
  // clock still ticks: we store the offset from real time, not a frozen instant.
  var offset = 0, init = false;
  function now() {
    if (!init) {
      init = true;
      try {
        var allowed = (typeof window !== 'undefined') && (window.PNS_INTERNAL || !/(^|\.)preparednotscared\.org$/.test(location.hostname));
        if (allowed) {
          var q = new URLSearchParams(location.search).get('now');
          if (q === 'real' || q === '0') sessionStorage.removeItem('pns_now_offset');
          else if (q && !isNaN(Date.parse(q))) sessionStorage.setItem('pns_now_offset', String(Date.parse(q) - Date.now()));
          offset = parseInt(sessionStorage.getItem('pns_now_offset') || '0', 10) || 0;
        }
      } catch (e) { offset = 0; }
    }
    return Date.now() + offset;
  }
  function isFake() { now(); return offset !== 0; }

  return { phase: phase, joinTag: joinTag, now: now, isFake: isFake, centralDay: centralDay };
});
