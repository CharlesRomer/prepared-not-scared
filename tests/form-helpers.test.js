const test = require('node:test');
const assert = require('node:assert/strict');
const F = require('../site/funnel/form-helpers.js');

test('names: any script, one word is fine, spaces trimmed', () => {
  assert.deepEqual(F.splitName('Adébáyọ̀ Ọláòlúwa'), { full: 'Adébáyọ̀ Ọláòlúwa', first: 'Adébáyọ̀', last: 'Ọláòlúwa' });
  assert.deepEqual(F.splitName('Chiamaka'), { full: 'Chiamaka', first: 'Chiamaka', last: '' });
  assert.deepEqual(F.splitName("Mary-Jane O'Brien"), { full: "Mary-Jane O'Brien", first: 'Mary-Jane', last: "O'Brien" });
  assert.deepEqual(F.splitName('Nnamdi Okonkwo-Eze'), { full: 'Nnamdi Okonkwo-Eze', first: 'Nnamdi', last: 'Okonkwo-Eze' });
  assert.deepEqual(F.splitName('   Angela    Mae   Smith  '), { full: 'Angela Mae Smith', first: 'Angela', last: 'Mae Smith' });
  assert.deepEqual(F.splitName('   '), { full: '', first: '', last: '' });
});

test('fallback E.164 (phone widget not loaded)', () => {
  assert.equal(F.fallbackE164('0803 123 4567', 'ng').e164, '+2348031234567');
  assert.equal(F.fallbackE164('+234 803 123 4567', 'us').e164, '+2348031234567');
  assert.equal(F.fallbackE164('07700 900123', 'gb').e164, '+447700900123');
  assert.equal(F.fallbackE164('024 123 4567', 'gh').e164, '+233241234567');
  assert.equal(F.fallbackE164('(512) 555-0142', 'us').e164, '+15125550142');
  assert.equal(F.fallbackE164('1 512 555 0142', 'us').e164, '+15125550142');
  assert.equal(F.fallbackE164('00 44 7700 900123', '').e164, '+447700900123');
  assert.equal(F.fallbackE164('0803 123 4567', '').e164, '', 'unknown country: no guess');
  assert.equal(F.fallbackE164('12345', 'us').e164, '');
});

test('consent box: SMS for US, WhatsApp elsewhere, both when unknown', () => {
  assert.equal(F.consentMode('us'), 'sms');
  assert.equal(F.consentMode('pr'), 'sms');
  assert.equal(F.consentMode('ng'), 'whatsapp');
  assert.equal(F.consentMode('gb'), 'whatsapp');
  assert.equal(F.consentMode('ca'), 'whatsapp');
  assert.equal(F.consentMode(''), 'both');
});


// /sms (Dec 30, PM/Viktor): the SAME form markup and the SAME code as the home page (head.js + funnel.js initForm), not a
// copy: internal flag, pixels, attribution incl. the remembered ad, consent proof, backup + register, Meta only for new.
test('/sms uses the funnel stack: config.js + head.js in <head>, data-page="sms", funnel-registration form, funnel.js; no assets/form.js', () => {
  const fs = require('fs');
  const html = fs.readFileSync(__dirname + '/../site/sms.html', 'utf8');
  assert.ok(html.indexOf('<script src="/funnel/config.js') < html.indexOf('<script src="/funnel/head.js'));
  assert.ok(html.indexOf('<script src="/funnel/head.js') < html.indexOf('<body'));
  assert.match(html, /<body data-page="sms">/);
  assert.match(html, /<form id="reg-form" name="funnel-registration" method="POST" action="\/confirmed" data-netlify="true" netlify-honeypot="pns_hp" novalidate>/);
  assert.match(html, /<input id="f-name" name="full_name"/);
  assert.ok(!/data-optin-on-phone/.test(html), 'boxes visible at once on the carrier page');
  assert.match(html, /<script src="\/funnel\/form-helpers\.js[^"]*"><\/script>\s*<script src="\/funnel\/funnel\.js[^"]*"><\/script>/);
  assert.ok(!/assets\/form\.js/.test(html)); assert.ok(!fs.existsSync(__dirname + '/../site/assets/form.js'));
  // /sms sends nothing to Meta (as live): the no-pixel flag is set before head.js, and funnel.js sends no event id from that page
  assert.ok(html.indexOf('window.PNS_NO_META = true') < html.indexOf('<script src="/funnel/head.js'));
  assert.match(fs.readFileSync(__dirname + '/../site/funnel/head.js', 'utf8'), /if \(PIXELS\.length && !internal && !window\.PNS_NO_META\)/);
  assert.match(fs.readFileSync(__dirname + '/../site/funnel/funnel.js', 'utf8'), /meta_event_id: page === 'sms' \? '' : 'reg_'/);
  const funnel = fs.readFileSync(__dirname + '/../site/funnel/funnel.js', 'utf8');
  assert.match(funnel, /else if \(page === 'sms'\) \{ var smsForm = \$\('#reg-form'\); if \(smsForm\) initForm\(smsForm\); \}/);
  // the hidden inputs Netlify Forms needs are the home form's (same list)
  const idx = fs.readFileSync(__dirname + '/../site/index.html', 'utf8');
  const hidden = h => Array.from(h.matchAll(/<input type="hidden" name="([a-z_]+)" \/>/g)).map(m => m[1]).filter(n => n !== 'email' && n !== 'internal').sort();
  const smsHidden = hidden(html.slice(html.indexOf('<form id="reg-form"'), html.indexOf('</form>')));
  const idxHidden = hidden(idx.slice(idx.indexOf('<form id="reg-form"'), idx.indexOf('</form>', idx.indexOf('<form id="reg-form"'))));
  assert.deepEqual(smsHidden, idxHidden);
});

// Failure handling (PM, Dec 30): HOME exactly as live main@209606d (backup row saved = the person goes on as registered);
// /sms ONLY is strict (success only when GHL saved; backup-only shows the retry message). tests/old-payload-parity and
// meta-parity cover the server; this pins the browser rule for both pages in the one initForm.
test('home failure handling = main (backup-only goes on as registered); /sms strict (retry message)', () => {
  const fs = require('fs');
  const here = fs.readFileSync(__dirname + '/../site/funnel/funnel.js', 'utf8');
  const block = here.match(/var strict = page === 'sms';\n\s*if \(strict \? !inGhl : \(!savedBackup && !inGhl\)\) \{[\s\S]*?return;\n\s*\}/);
  assert.ok(block, 'failure block present');
  assert.match(block[0], /errEl\.textContent = strict && savedBackup\n\s*\? "We saved your details but couldn't confirm your seat yet\. Please try again in a minute\."\n\s*: 'Something went wrong on our side\. Please try again\.';/);
  // Evaluate the condition as home and as /sms for the four (backup, ghl) outcomes
  const stop = (page, savedBackup, inGhl) => { const strict = page === 'sms'; return strict ? !inGhl : (!savedBackup && !inGhl); };
  const msg = (page, savedBackup) => (page === 'sms' && savedBackup) ? "We saved your details but couldn't confirm your seat yet. Please try again in a minute." : 'Something went wrong on our side. Please try again.';
  // home: main's rule, `if (!savedBackup && !inGhl)` with its one message
  assert.equal(stop('home', true, false), false, 'home: GHL failed, backup saved -> carries on as registered (main)');
  assert.equal(stop('home', false, true), false); assert.equal(stop('home', true, true), false);
  assert.equal(stop('home', false, false), true); assert.equal(msg('home', false), 'Something went wrong on our side. Please try again.');
  // /sms: strict
  assert.equal(stop('sms', true, false), true, '/sms: GHL failed, backup saved -> retry message');
  assert.equal(msg('sms', true), "We saved your details but couldn't confirm your seat yet. Please try again in a minute.");
  assert.equal(stop('sms', false, false), true); assert.equal(stop('sms', true, true), false); assert.equal(stop('sms', false, true), false);
  const main = process.env.MAIN_DIR || '/tmp/mainwt';
  if (fs.existsSync(main + '/site/funnel/funnel.js')) {
    const m = fs.readFileSync(main + '/site/funnel/funnel.js', 'utf8');
    assert.match(m, /if \(!savedBackup && !inGhl\) \{[\s\S]*?errEl\.textContent = 'Something went wrong on our side\. Please try again\.';/, 'main still has the rule this mirrors');
  }
});
