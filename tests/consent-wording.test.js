// The consent wording must be the same everywhere a box is shown: the form on / (the source), the second chance on
// /confirmed, and /sms (the page given to the carriers). The text a visitor sees is what gets stored as proof.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const read = f => fs.readFileSync(path.join(__dirname, '..', 'site', f), 'utf8');
const label = (html, id) => { const m = html.match(new RegExp('<label for="' + id + '">([\\s\\S]*?)</label>')); return m ? m[1].replace(/\s+/g, ' ').trim() : null; };
const version = (html, ch, from) => { const m = html.slice(from).match(new RegExp('data-channel="' + ch + '" data-consent-version="([^"]+)"')); return m ? m[1] : null; };

const V5 = 'Yes, text me. I agree to receive recurring automated text messages from PRGN Live Events LLC about Prepared, Not Scared 2027 at the number provided, including event reminders and event updates. Consent is not a condition of registration or purchase. Message frequency varies. Msg & data rates may apply. Reply STOP to opt out, HELP for help.';
const plain = html => html.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();

test('home = ONE reminders box (exact Charles/Viktor wording + Terms/Privacy links); /sms = the same reminders box + the offers box', () => {
  const idx = read('index.html'), sms = read('sms.html'), conf = read('confirmed.html');
  const src = label(idx, 'f-sms');
  assert.equal(plain(src), V5 + ' See our Privacy Policy and Terms.');
  assert.match(src, /<a href="\/privacy" target="_blank" rel="noopener">Privacy Policy<\/a> and <a href="\/terms" target="_blank" rel="noopener">Terms<\/a>\.$/);
  assert.equal(label(sms, 'f-sms'), src, 'reminders label on /sms = home');
  assert.equal(label(sms, 'f-whatsapp'), label(idx, 'f-whatsapp'), 'whatsapp label on /sms = home');
  assert.equal(label(idx, 'f-sms-offers'), null, 'home: no offers box');
  assert.equal(label(sms, 'f-sms-offers'), label(conf, 'o-sms-offers'), 'offers label on /sms = /confirmed');
  for (const html of [idx, sms]) { assert.equal(version(html, 'sms', 0), 'sms_v5_events'); assert.equal(version(html, 'whatsapp', 0), 'whatsapp_v2'); }
  assert.equal(version(sms, 'sms_offers', 0), 'sms_v5_offers'); assert.equal(version(idx, 'sms_offers', 0), null);
  const idxForm = idx.slice(idx.indexOf('<form id="reg-form"'), idx.indexOf('</form>', idx.indexOf('<form id="reg-form"'))), smsForm = sms.slice(sms.indexOf('<form id="reg-form"'), sms.indexOf('</form>'));
  assert.equal((idxForm.match(/class="optin"/g) || []).length, 2, 'home: SMS + WhatsApp');
  assert.equal((smsForm.match(/class="optin"/g) || []).length, 3, '/sms: SMS + offers + WhatsApp');
  assert.ok(smsForm.indexOf('data-channel="sms"') < smsForm.indexOf('data-channel="sms_offers"') && smsForm.indexOf('data-channel="sms_offers"') < smsForm.indexOf('data-channel="whatsapp"'), 'offers box sits under the reminders box');
});

test('/confirmed: the same reminders box as / plus the offers box (its own version + wording), WhatsApp unchanged', () => {
  const idx = read('index.html'), conf = read('confirmed.html');
  const from = conf.indexOf('id="optin-again"');
  assert.equal(label(conf, 'o-sms'), label(idx, 'f-sms'));
  assert.equal(label(conf, 'o-whatsapp'), label(idx, 'f-whatsapp'));
  assert.equal(version(conf, 'sms', from), 'sms_v5_events'); assert.equal(version(conf, 'sms_offers', from), 'sms_v5_offers'); assert.equal(version(conf, 'whatsapp', from), 'whatsapp_v2');
  const b = label(conf, 'o-sms-offers');
  assert.match(b, /^<strong>Yes, text me offers\.<\/strong> I agree to receive recurring automated marketing text messages from PRGN Live Events LLC at the number provided with offers and promotions for Prepared, Not Scared 2027\./);
  for (const l of [label(idx, 'f-sms'), b]) { assert.match(l, /Consent is not a condition of/); assert.match(l, /Message frequency varies/); assert.match(l, /Msg &amp; data rates may apply/); assert.match(l, /STOP/); assert.match(l, /HELP/); assert.match(l, /Privacy Policy/); assert.match(l, /Terms/); }
  assert.doesNotMatch(label(idx, 'f-sms'), /offers|promotion/i);
  for (const html of [idx, conf, read('sms.html')]) assert.ok(!/type="checkbox"[^>]*\bchecked\b/.test(html), 'no checked attribute on a consent box');
  // /confirmed knows the case from what the form stored (ticked.sms): reminders ticked -> offers only; else both
  const F = fs.readFileSync(path.join(__dirname, '..', 'site', 'funnel', 'funnel.js'), 'utf8');
  assert.match(F, /var remindersDone = !!\(o\.ticked && o\.ticked\.sms\);/);
  assert.match(F, /var chans = o\.ch === 'sms' \? \(remindersDone \? \['sms_offers'\] : \['sms', 'sms_offers'\]\) : \['whatsapp'\];/);
  assert.match(F, /var again = data\.phone && \(\(och === 'sms' && !offersYes\) \|\| \(och === 'whatsapp' && !waYes\)\);/);
});
