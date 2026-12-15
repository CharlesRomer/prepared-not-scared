// Regenerates the two calendar files from site/funnel/config.js. Run after changing the session times:
//   node scripts/build-ics.js
const fs = require('fs');
const path = require('path');
const Cal = require('../site/funnel/calendar.js');
const C = require('./load-config')();
const cal = Cal.build(C);
const DTSTAMP = '20261215T000000Z'; // fixed so the files only change when the times change
const out = (file, calName, events) => {
  fs.writeFileSync(path.join(__dirname, '..', 'site', file), Cal.ics({ calName, dtstamp: DTSTAMP, events }));
  console.log('wrote site/' + file + ' (' + events.length + ' events)');
};
out(cal.icsPath.slice(1), C.name, cal.main);
out(cal.icsVipPath.slice(1), C.name + ' (VIP)', cal.main.concat(cal.vip));
