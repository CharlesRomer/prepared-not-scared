// Calendar helpers shared by the browser (window.PNSCal), the .ics build script and the register function
// (require). Times are always stored as ISO with an offset and written to calendars in UTC ("Z"), so a
// calendar app shows them in the reader's own zone. Pages and emails still SAY "6 PM Central" only.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PNSCal = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  function stamp(d) { return new Date(d).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z'); }
  function addMin(d, m) { return new Date(new Date(d).getTime() + m * 60000); }

  // One Google Calendar link for N consecutive days at the same time (RRULE DAILY;COUNT=N).
  function googleLink(o) {
    var start = new Date(o.start);
    var p = [
      'action=TEMPLATE',
      'text=' + encodeURIComponent(o.title),
      'dates=' + stamp(start) + '/' + stamp(addMin(start, o.minutes)),
      'details=' + encodeURIComponent(o.details || ''),
      'location=' + encodeURIComponent(o.location || ''),
      'ctz=' + encodeURIComponent(o.ctz || 'America/Chicago'),
    ];
    if (o.count > 1) p.push('recur=' + encodeURIComponent('RRULE:FREQ=DAILY;COUNT=' + o.count));
    return 'https://calendar.google.com/calendar/render?' + p.join('&');
  }

  // RFC 5545 text escaping + 75-octet line folding.
  function esc(s) { return String(s).replace(/\\/g, '\\\\').replace(/;/g, '\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n'); }
  function fold(line) {
    var out = [], cur = '', bytes = 0;
    for (var i = 0; i < line.length; i++) {
      var ch = line[i], b = unescape(encodeURIComponent(ch)).length;
      if (bytes + b > (out.length ? 74 : 75)) { out.push(cur); cur = ''; bytes = 0; }
      cur += ch; bytes += b;
    }
    out.push(cur);
    return out.join('\r\n ');
  }
  // events: [{uid, start, minutes, title, description, url}]
  function ics(o) {
    var L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Prepared Not Scared 2027//Funnel//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:' + esc(o.calName)];
    o.events.forEach(function (e) {
      L.push('BEGIN:VEVENT', 'UID:' + e.uid, 'DTSTAMP:' + o.dtstamp, 'DTSTART:' + stamp(e.start), 'DTEND:' + stamp(addMin(e.start, e.minutes)),
        'SUMMARY:' + esc(e.title), 'DESCRIPTION:' + esc(e.description), 'LOCATION:' + esc(e.url), 'URL:' + e.url,
        'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + esc(e.title), 'TRIGGER:-PT30M', 'END:VALARM', 'END:VEVENT');
    });
    L.push('END:VCALENDAR');
    return L.map(fold).join('\r\n') + '\r\n';
  }

  // Everything the pages, the .ics files and the email need, from the config.
  // Wording: Copy & Scripts thank-you copy v1.0 §2 (per-night titles in the .ics; one generic title for the
  // single Google link, because one RRULE link can't carry per-night titles).
  function build(C) {
    var n = C.sessions.length;
    // Calendar links carry their own source (Viktor, Dec 29: every link we control is tagged), never any personal data.
    var live = C.liveUrl + (C.liveUrl.indexOf('?') === -1 ? '?' : '&') + 'utm_source=calendar&utm_medium=reminder&utm_campaign=pns27_live';
    var details = "Dr. Stella Immanuel's free online event. Watch here: " + live + '\nStarts at 6 PM Central. Bring a pen and paper. Stay to the end for the password to tonight\'s workbook.';
    var vipDetails = "Dr. Stella Immanuel's VIP hour, 5 PM Central, one hour before each night. Watch here: " + live;
    var main = C.sessions.map(function (s, i) {
      return { uid: 'pns2027-night' + (i + 1) + '@preparednotscared.org', start: s, minutes: C.sessionMinutes,
        title: C.name + ' · Night ' + (i + 1) + ': ' + C.nightTitles[i] + ' (Dr. Stella, live online)', description: details, url: live };
    });
    var vip = C.sessions.map(function (s, i) {
      return { uid: 'pns2027-vip' + (i + 1) + '@preparednotscared.org', start: addMin(s, -C.vipMinutesBefore).toISOString(), minutes: C.vipMinutesBefore,
        title: C.name + ' · VIP hour, Night ' + (i + 1) + ' (Dr. Stella, live online)', description: vipDetails, url: live };
    });
    return {
      main: main, vip: vip,
      google: googleLink({ title: C.name + ' · Dr. Stella, live online (' + n + ' nights)', start: C.sessions[0], minutes: C.sessionMinutes, count: n, details: details, location: live }),
      googleVip: googleLink({ title: C.name + ' · VIP hour with Dr. Stella (' + n + ' nights)', start: vip[0].start, minutes: C.vipMinutesBefore, count: n, details: vipDetails, location: live }),
      icsPath: '/prepared-not-scared-2027.ics',
      icsVipPath: '/prepared-not-scared-2027-vip.ics',
    };
  }

  return { stamp: stamp, addMin: addMin, googleLink: googleLink, ics: ics, build: build };
});
