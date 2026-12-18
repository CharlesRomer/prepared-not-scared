const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const loadConfig = require('../scripts/load-config');
const EVENT = require('../netlify/functions/lib/event');
const Cal = require('../site/funnel/calendar.js');
const email = require('../netlify/functions/lib/confirmation-email');

const C = loadConfig();

test('server event facts match site/funnel/config.js', () => {
  for (const k of ['name', 'host', 'siteUrl', 'sessions', 'nightTitles', 'sessionMinutes', 'vipMinutesBefore', 'liveUrl', 'supportEmail']) {
    assert.deepEqual(EVENT[k], C[k], k);
  }
});

test('sessions are 6 PM Central, Jan 19-22 2027 (00:00Z Jan 20-23)', () => {
  assert.deepEqual(C.sessions.map(s => new Date(s).toISOString()), ['2027-01-20T00:00:00.000Z', '2027-01-21T00:00:00.000Z', '2027-01-22T00:00:00.000Z', '2027-01-23T00:00:00.000Z']);
});

test('the .ics files on disk are up to date with the config', () => {
  const cal = Cal.build(C);
  const main = fs.readFileSync(path.join(__dirname, '..', 'site', 'prepared-not-scared-2027.ics'), 'utf8');
  const vip = fs.readFileSync(path.join(__dirname, '..', 'site', 'prepared-not-scared-2027-vip.ics'), 'utf8');
  assert.equal(main, Cal.ics({ calName: C.name, dtstamp: '20261215T000000Z', events: cal.main }), 'run: node scripts/build-ics.js');
  assert.equal(vip, Cal.ics({ calName: C.name + ' (VIP)', dtstamp: '20261215T000000Z', events: cal.main.concat(cal.vip) }), 'run: node scripts/build-ics.js');
  assert.equal((main.match(/BEGIN:VEVENT/g) || []).length, 4);
  assert.equal((vip.match(/BEGIN:VEVENT/g) || []).length, 8);
  assert.deepEqual(main.match(/DTSTART:\S+/g), ['DTSTART:20270120T000000Z', 'DTSTART:20270121T000000Z', 'DTSTART:20270122T000000Z', 'DTSTART:20270123T000000Z']);
  assert.deepEqual(main.match(/DTEND:\S+/g), ['DTEND:20270120T013000Z', 'DTEND:20270121T013000Z', 'DTEND:20270122T013000Z', 'DTEND:20270123T013000Z']);
  for (const line of main.split('\r\n')) assert.ok(Buffer.byteLength(line) <= 75, 'line too long: ' + line);
  assert.ok(main.endsWith('\r\n'));
  // Unfolded SUMMARY of night 1 is Copy's exact title
  const unfolded = main.replace(/\r\n /g, '');
  assert.match(unfolded, /SUMMARY:Prepared\\, Not Scared 2027 · Night 1: Why We Prepare \(Dr. Stella\\, live online\)/);
  assert.match(unfolded, /TRIGGER:-PT30M/);
});

test('google link: one link, 4 daily repeats, Copy title, Chicago tz', () => {
  const g = decodeURIComponent(Cal.build(C).google);
  assert.match(g, /text=Prepared, Not Scared 2027 · Dr\. Stella, live online \(4 nights\)&/);
  assert.match(g, /dates=20270120T000000Z\/20270120T013000Z/);
  assert.match(g, /recur=RRULE:FREQ=DAILY;COUNT=4/);
  assert.match(g, /ctz=America\/Chicago/);
});

test('confirmation email: greeting, slots, plain text, footer', () => {
  const a = email.render({ first_name: 'Angela' });
  assert.equal(a.subject, "You're in. Your 4 nights start Jan 19");
  assert.match(a.html, /Hi Angela,/);
  assert.match(a.text, /^Hi Angela,/);
  assert.match(a.text, /Apple or Outlook: https:\/\/preparednotscared\.org\/prepared-not-scared-2027\.ics/);
  assert.match(a.text, /This is your link to watch\. Keep this email:\nhttps:\/\/preparednotscared\.org\/live/);
  assert.ok(a.html.includes('href="https://calendar.google.com/calendar/render?action=TEMPLATE'));
  assert.ok(!/\{\w+\}/.test(a.html + a.text), 'no unfilled slots');
  assert.match(a.html, /PRGN Live Events LLC, 1500 N Grant St, Denver, CO 80203/);
  assert.match(email.render({}).text, /^Hi Family,/);
  assert.match(email.render({ first_name: '<b>x</b>' }).html, /Hi &lt;b&gt;x&lt;\/b&gt;,/);
  // Step 2 = the Readiness Score with her own #r= link; the names step follows as "one thing to do tonight"
  const b = email.render({ first_name: 'Angela', email: 'Angela@Example.com' });
  assert.match(b.text, /2\. Take your Readiness Score\. It shows where your house stands today\.\nhttps:\/\/preparednotscared\.org\/score#r=/);
  const link = b.text.match(/https:\/\/preparednotscared\.org\/score#r=([A-Za-z0-9_-]+)/);
  assert.deepEqual(JSON.parse(Buffer.from(link[1], 'base64url').toString('utf8')), { first_name: 'Angela', email: 'angela@example.com' });
  assert.ok(b.html.includes('href="https://preparednotscared.org/score#r=' + link[1] + '"'));
  assert.match(b.text, /One thing to do tonight: write down every person/);
  assert.ok(b.text.indexOf('Take your Readiness Score') < b.text.indexOf('One thing to do tonight'));
  assert.equal(email.render({}).text.match(/https:\/\/preparednotscared\.org\/score\S*/)[0], 'https://preparednotscared.org/score');
  // Accented names survive the round trip
  const n = email.scoreLink('Adébáyọ̀', 'a@b.co').split('#r=')[1];
  assert.equal(JSON.parse(Buffer.from(n, 'base64url').toString('utf8')).first_name, 'Adébáyọ̀');
  // No health words anywhere in the email
  assert.ok(!/covid|vaccin|ivermectin|supplement|cure|detox|immune|health/i.test(a.text));
});
