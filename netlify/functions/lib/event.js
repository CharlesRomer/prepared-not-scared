// Event facts the server needs (confirmation email + calendar links). MUST match site/funnel/config.js;
// tests/event.test.js fails if they drift. Calendar links are built by the same code the pages use.
const Cal = require('../../../site/funnel/calendar.js');

const EVENT = {
  name: 'Prepared, Not Scared 2027',
  host: 'Dr. Stella Immanuel',
  siteUrl: 'https://preparednotscared.org',
  sessions: [
    '2027-01-19T18:00:00-06:00',
    '2027-01-20T18:00:00-06:00',
    '2027-01-21T18:00:00-06:00',
    '2027-01-22T18:00:00-06:00',
  ],
  nightTitles: ['Why we prepare', "Your family's 72-hour plan", 'Water and power', 'Every step, up to three months'],
  sessionMinutes: 90,
  vipMinutesBefore: 60,
  liveUrl: 'https://preparednotscared.org/live',
  supportEmail: 'support@preparednotscared.org',
};
const cal = Cal.build(EVENT);
EVENT.googleCalendarLink = cal.google;
EVENT.icsLink = EVENT.siteUrl + cal.icsPath;

module.exports = EVENT;
