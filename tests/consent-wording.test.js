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
  for (const ch of ['sms', 'whatsapp']) {
    const src = label(idx, 'f-' + ch);
    assert.ok(src && src.length > 100, ch + ' label found on /');
    assert.equal(label(conf, 'o-' + ch), src, ch + ' label on /confirmed');
    assert.equal(label(sms, 'f-' + ch), src, ch + ' label on /sms');
  }
});

test('consent versions on /confirmed match the form on /; boxes never pre-ticked', () => {
  const idx = read('index.html'), conf = read('confirmed.html');
  for (const ch of ['sms', 'whatsapp']) assert.equal(version(conf, ch, conf.indexOf('id="optin-again"')), version(idx, ch, 0));
  for (const html of [idx, conf]) assert.ok(!/type="checkbox"[^>]*\bchecked\b/.test(html), 'no checked attribute on a consent box');
});
