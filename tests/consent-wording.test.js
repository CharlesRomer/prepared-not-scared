// The consent wording must be the same everywhere a box is shown: the form on / (the source), the second chance on
// /confirmed, and /sms (the page given to the carriers). The text a visitor sees is what gets stored as proof.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const read = f => fs.readFileSync(path.join(__dirname, '..', 'site', f), 'utf8');
const label = (html, id) => { const m = html.match(new RegExp('<label for="' + id + '">([\\s\\S]*?)</label>')); return m ? m[1].replace(/\s+/g, ' ').trim() : null; };
const version = (html, ch, from) => { const m = html.slice(from).match(new RegExp('data-channel="' + ch + '" data-consent-version="([^"]+)"')); return m ? m[1] : null; };

test('consent labels on /confirmed and /sms are identical to the form on /', () => {
  const idx = read('index.html'), conf = read('confirmed.html'), sms = read('sms.html');
  for (const ch of ['sms', 'sms-offers', 'whatsapp']) {
    const src = label(idx, 'f-' + ch);
    assert.ok(src && src.length > 100, ch + ' label found on /');
    assert.equal(label(conf, 'o-' + ch), src, ch + ' label on /confirmed');
    assert.equal(label(sms, 'f-' + ch), src, ch + ' label on /sms');
  }
});

test('consent versions on /confirmed match the form on /; boxes never pre-ticked', () => {
  const idx = read('index.html'), conf = read('confirmed.html');
  for (const ch of ['sms', 'sms_offers', 'whatsapp']) assert.equal(version(conf, ch, conf.indexOf('id="optin-again"')), version(idx, ch, 0));
  for (const html of [idx, conf]) assert.ok(!/type="checkbox"[^>]*\bchecked\b/.test(html), 'no checked attribute on a consent box');
});

// Twilio error 1401 (Dec 30): one opt-in may not cover several use cases. Two SMS boxes, each worded for its own use,
// each keeping the frequency / rates / HELP-STOP / privacy / terms language; the WhatsApp box unchanged.
test('two SMS boxes: separate uses, separate versions, both with the required carrier language', () => {
  const idx = read('index.html');
  const a = label(idx, 'f-sms'), b = label(idx, 'f-sms-offers');
  assert.match(a, /event reminders and account and purchase notifications/); assert.doesNotMatch(a, /offers|promotion/i);
  assert.match(b, /offers and promotions/); assert.doesNotMatch(b, /reminder|account|purchase notif/i);
  for (const l of [a, b]) {
    assert.match(l, /PRGN Live Events LLC/); assert.match(l, /Consent is not a condition of purchase/); assert.match(l, /Message frequency varies/);
    assert.match(l, /Msg &amp; data rates may apply/); assert.match(l, /Reply HELP for help or STOP to cancel/); assert.match(l, /Privacy Policy/); assert.match(l, /Terms/);
  }
  assert.equal(version(idx, 'sms', 0), 'sms_v4_events'); assert.equal(version(idx, 'sms_offers', 0), 'sms_v4_offers');
  const whatsapp = label(idx, 'f-whatsapp');
  assert.match(whatsapp, /^<strong>Yes, message me on WhatsApp\.<\/strong> I agree to receive messages from Prepared, Not Scared 2027 on WhatsApp/);
  const sms = fs.readFileSync(path.join(__dirname, '..', 'site', 'assets', 'form.js'), 'utf8');
  assert.match(sms, /sms: 'sms_v4_events', sms_offers: 'sms_v4_offers', whatsapp: 'whatsapp_v2'/);
});
