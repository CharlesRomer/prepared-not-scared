const crypto = require('crypto');
// Registration for Prepared, Not Scared 2027 (POST JSON from /funnel/funnel.js).
//
// Runs in parallel, and never fails a registration because of them (Netlify Forms keeps a backup copy):
//   1) PNS GHL sub-account: upsert contact (+ pns_* custom fields), add tags, send the confirmation email once.
//   2) Meta Conversions API: CompleteRegistration with the browser pixel's event_id (deduplicated by Meta).
//   3) CDR GHL sub-account (backup SMS sender): GATED, see cdrAllowed(). Off until consent wording names CDR.
// Other events: score_completed (/score), vip_checkout_started (/vip), messaging_optin (the second chance for texts on
// /confirmed: the consent only, never an email, Meta event or ad field).
// Responds 200 {ok:true, ghl, meta, cdr} with each 'ok' | 'skipped' | 'failed'.
//
// Env vars (Netlify site settings, all secret, scope Functions; redeploy after changing):
//   GHL_PIT_PNS (fallback GHL_PIT)   Private Integration token of the PNS sub-account
//   GHL_LOCATION_ID                  default TVXBIkNqrQ4ZS0UvnoKk (PNS sub-account)
//   SEND_CONFIRMATION_EMAIL=1        turns on the confirmation email (only after Charles approves the copy)
//   META_DATASET_ID, META_CAPI_TOKEN Dr. Stella's dataset (pixel) ID + Conversions API token
//   META_TEST_EVENT_CODE             only while testing in Events Manager; delete afterwards
//   CDR_SYNC_ENABLED=1, GHL_PIT_CDR, GHL_CDR_LOCATION_ID (default DFP2ZxMAUJBlGkoQlwyI)
const ghl = require('./lib/ghl');
const meta = require('./lib/meta');
const email = require('./lib/confirmation-email');
// Readiness Score v2: the same words and math the page uses. The server recomputes every number from the 30 answers.
const SCORE_DATA = require('../../site/funnel/score-content.js');
const SCORE = require('../../site/funnel/score-core.js');

const PNS_LOCATION_DEFAULT = 'TVXBIkNqrQ4ZS0UvnoKk';
const CDR_LOCATION_DEFAULT = 'DFP2ZxMAUJBlGkoQlwyI';
const ALLOWED_EVENTS = ['registration', 'vip_checkout_started', 'score_completed', 'messaging_optin'];
// Readiness Score codes (site/funnel/score-content.js, documented at its top). Anything else is refused, so fields and
// tags stay a known set. Household answers are checked against the allow-lists in score-content.js (SCORE.cleanHousehold).
const SCORE_BANDS = SCORE_DATA.bands.map(b => b.code);
const SCORE_AREAS = SCORE_DATA.areas.map(a => a.code);
const SCORE_HOUSE = SCORE_DATA.household.questions.map(q => q.field);
// Household answer -> tag prefix (SPEC_v2 part 3: pns_home_*, pns_worry_*; the rest follow the same pattern).
const HOUSE_TAG = { home: 'pns_home_', people: 'pns_people_', depends: 'pns_dep_', worry: 'pns_worry_', held_back: 'pns_heldback_', budget: 'pns_budget_', ready: 'pns_ready_', trained: 'pns_trained_' };
const E164 = /^\+[1-9]\d{7,14}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const CHAIN_BUDGET_MS = 8000;
const recentEmails = new Map(); // email -> time sent, per warm container (stops double-tap double sends)

const json = (statusCode, obj) => ({ statusCode, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }, body: JSON.stringify(obj) });
const str = (v, max) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, max);
const truthy = v => v === true || v === 'true';

// Clean, bounded copy of what the browser sent. Consent text + version are stored exactly as sent.
// A ManyChat subscriber token (?mcp_token=) identifies the person: never stored (head.js removes it before the page
// posts; this is the server-side guarantee). Everything else in the URL stays.
function scrubUrl(u) { return u.replace(/([?&])mcp_token=[^&#]*(&|(?=#)|$)/, (m, a, b) => (b === '&' ? a : '')).replace(/[?&]$/, '').replace(/[?&](?=#)/, ''); }
function normalize(d) {
  const phone = E164.test(str(d.phone, 20)) ? str(d.phone, 20) : '';
  const first = str(d.first_name, 80) || str(d.full_name, 120).split(' ')[0];
  const out = {
    event: str(d.event, 40) || 'registration',
    first_name: first,
    last_name: str(d.last_name, 120),
    full_name: str(d.full_name, 200) || [first, str(d.last_name, 120)].filter(Boolean).join(' '),
    email: str(d.email, 200).toLowerCase(),
    phone,
    phone_raw: str(d.phone_raw, 40),
    phone_country: str(d.phone_country, 2).toLowerCase(),
    timezone: str(d.timezone, 60),
    page_url: scrubUrl(String(d.page_url || '')).slice(0, 1000),
    registered_at: str(d.registered_at, 40) || new Date().toISOString(),
    hero_variant: str(d.hero_variant, 20),
    meta_event_id: str(d.meta_event_id, 99),
    fbp: str(d.fbp, 200), fbc: str(d.fbc, 500),
    internal: truthy(d.internal),
  };
  ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'utm_id', 'fbclid', 'ad_id', 'adset_id', 'placement'].forEach(k => { out[k] = str(d[k], 300); });
  if (out.event === 'score_completed') out.score = scoreFrom(d);
  // Messaging consent needs a usable number; otherwise it is recorded as not given.
  for (const ch of ['sms', 'sms_offers', 'whatsapp']) {
    const yes = truthy(d[ch + '_consent']) && !!phone;
    out[ch + '_consent'] = yes;
    out[ch + '_consent_at'] = yes ? (str(d[ch + '_consent_at'], 40) || new Date().toISOString()) : '';
    out[ch + '_consent_version'] = yes ? str(d[ch + '_consent_version'], 40) : '';
    out[ch + '_consent_text'] = yes ? str(d[ch + '_consent_text'], 1500) : '';
  }
  return out;
}

// Readiness Score v2 post -> { ok, fields, tags } recomputed from pns_rs_answers, or { ok: false }. Strict: the 30 answers
// must be exactly 30 digits 0-4; every household answer must be on its allow-list (required ones present, "pick up to"
// and "No one" rules kept); any number the browser also sent (pct, band, areas, lowest, night, priority count) must match.
function scoreFrom(d) {
  const bad = { ok: false };
  if (str(d.pns_rs_version, 30) !== SCORE_DATA.version) return bad;
  const answers = SCORE.parseAnswers(str(d.pns_rs_answers, 100), SCORE_DATA);
  if (!answers) return bad;
  const house = SCORE.cleanHousehold(Object.fromEntries(SCORE_HOUSE.map(f => [f, str(d['pns_rs_' + f], 120)])), SCORE_DATA);
  if (!house) return bad;
  const res = SCORE.compute(answers, SCORE_DATA);
  const fields = {
    pns_rs_version: SCORE_DATA.version,
    pns_rs_pct: String(res.pct),
    pns_rs_band: res.band,
    pns_rs_lowest_area: res.lowest,
    pns_rs_night: String(res.night),
    pns_rs_priority_count: String(res.priorityCount),
    pns_rs_answers: SCORE.answerString(answers, SCORE_DATA),
  };
  res.areas.forEach((a, k) => { fields['pns_rs_area_' + (k + 1)] = String(a.pct); });
  for (const k of Object.keys(fields)) {
    if (d[k] != null && d[k] !== '' && str(d[k], 100) !== fields[k]) return bad; // the page and the server disagree
  }
  SCORE_HOUSE.forEach(f => { fields['pns_rs_' + f] = house[f]; });
  const at = str(d.pns_rs_at, 40);
  fields.pns_rs_at = /^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/.test(at) ? at : new Date().toISOString();
  if (!SCORE_BANDS.includes(res.band) || !SCORE_AREAS.includes(res.lowest)) return bad;
  const tags = ['pns2027-score-done', 'pns2027-score-' + res.band.replace(/_/g, '-'), 'pns2027-lowest-' + res.lowest];
  SCORE_HOUSE.forEach(f => { if (house[f]) house[f].split(',').forEach(v => tags.push(HOUSE_TAG[f] + v)); });
  if (house.ready === 'now') tags.push('pns2027-hot-lead');
  return { ok: true, fields, tags };
}

function contactBase(r) {
  const c = { firstName: r.first_name, email: r.email, source: 'preparednotscared.org' };
  if (r.last_name) c.lastName = r.last_name;
  if (r.full_name) c.name = r.full_name;
  if (r.phone) c.phone = r.phone;
  if (r.timezone) c.timezone = r.timezone;
  if (r.phone_country) c.country = r.phone_country.toUpperCase();
  return c;
}

// Consent fields are only ever written when consent was given (a later sign-up without the box never erases it).
// Since Dec 30 (Twilio error 1401) SMS consent is two boxes stored apart (Viktor's fields): pns_sms_events_consent* =
// event reminders + account/purchase notices (version sms_v4_events; tag pns2027-sms-optin as before, so the confirmation
// text and reminder workflows need no change) and pns_sms_offers_consent* = offers and promotions (sms_v4_offers; NEW tag
// pns2027-sms-offers, never the old one). The five old pns_sms_consent* fields (sms_v3 records) are never written again.
// Each consent keeps the page it was given on (the sign-up page, or /confirmed for the second chance).
function consentValues(r) {
  const v = {};
  if (r.sms_consent) Object.assign(v, { pns_sms_events_consent: 'true', pns_sms_events_consent_at: r.sms_consent_at, pns_sms_events_consent_text: r.sms_consent_text, pns_sms_events_consent_version: r.sms_consent_version, pns_sms_events_consent_page: r.page_url });
  if (r.sms_offers_consent) Object.assign(v, { pns_sms_offers_consent: 'true', pns_sms_offers_consent_at: r.sms_offers_consent_at, pns_sms_offers_consent_text: r.sms_offers_consent_text, pns_sms_offers_consent_version: r.sms_offers_consent_version, pns_sms_offers_consent_page: r.page_url });
  if (r.whatsapp_consent) Object.assign(v, { pns_whatsapp_consent: 'true', pns_whatsapp_consent_at: r.whatsapp_consent_at, pns_whatsapp_consent_text: r.whatsapp_consent_text, pns_whatsapp_consent_version: r.whatsapp_consent_version, pns_whatsapp_consent_page: r.page_url });
  return v;
}

async function safeFieldIds(api) {
  try { return await api.fieldIds(); } catch (e) { console.error('register: custom fields lookup failed', e.message); return {}; }
}

// ---- 1) PNS sub-account ----
async function pnsChain(r, env, deadline, onContact) {
  const token = env.GHL_PIT_PNS || env.GHL_PIT;
  if (!token) return 'skipped';
  const api = ghl.client({ token, locationId: env.GHL_LOCATION_ID || PNS_LOCATION_DEFAULT, deadline });
  try {
    if (r.event === 'vip_checkout_started') {
      const c = await api.upsert({ email: r.email });
      await api.addTags(c.id, ['pns2027-vip-checkout-started']);
      return 'ok';
    }
    if (r.event === 'score_completed') {
      // Readiness Score: email (+ first name), the pns_rs_* fields and the score tags. No phone, no email, no Meta, no CDR.
      // Fields that don't exist in GHL yet are skipped (scripts/ghl-setup-fields.js --apply creates them).
      const sc = r.score;
      const ids = await safeFieldIds(api);
      const contact = { email: r.email, customFields: ghl.customFields(ids, sc.fields) };
      if (r.first_name) contact.firstName = r.first_name;
      const c = await api.upsert(contact);
      await api.addTags(c.id, sc.tags.concat(r.internal ? ['pns2027-internal'] : []));
      return 'ok';
    }
    if (r.event === 'messaging_optin') {
      // Second chance on /confirmed (Accounts, Dec 18): the consent + the number it is for, and the opt-in tags.
      // Nothing else: no ad fields, no landing page, no first-sign-up fields, no email, no Meta, no CDR.
      const ids = await safeFieldIds(api);
      const values = consentValues(r);
      const contact = { email: r.email, phone: r.phone, customFields: ghl.customFields(ids, values) };
      let c;
      try {
        c = await api.upsert(contact);
      } catch (e) {
        if (!(e.status >= 400 && e.status < 500 && e.status !== 429)) throw e;
        console.error('register: GHL rejected the opt-in phone, retrying without it -', e.message);
        delete contact.phone;
        contact.customFields = ghl.customFields(ids, Object.assign({}, values, { pns_phone_raw: r.phone }));
        c = await api.upsert(contact);
      }
      await api.addTags(c.id, [].concat(r.sms_consent ? ['pns2027-sms-optin'] : [], r.sms_offers_consent ? ['pns2027-sms-offers'] : [],
        r.whatsapp_consent ? ['pns2027-whatsapp-optin'] : [], ['pns2027-optin-thankyou'], r.internal ? ['pns2027-internal'] : []));
      return 'ok';
    }
    const ids = await safeFieldIds(api);
    const values = Object.assign(consentValues(r), {
      pns_phone_raw: r.phone ? '' : r.phone_raw, pns_phone_country: r.phone_country,
      pns_utm_source: r.utm_source, pns_utm_medium: r.utm_medium, pns_utm_campaign: r.utm_campaign,
      pns_utm_content: r.utm_content, pns_utm_term: r.utm_term, pns_fbclid: r.fbclid,
      pns_ad_id: r.ad_id, pns_adset_id: r.adset_id, pns_placement: r.placement, pns_utm_id: r.utm_id,
      pns_landing_page: r.page_url, pns_registered_at: r.registered_at, pns_hero_variant: r.hero_variant,
    });
    const contact = Object.assign(contactBase(r), { customFields: ghl.customFields(ids, values, ghl.AD_SET_KEYS) }); // no tags here: upsert would replace them
    // Shared phone (Charles's test, Dec 24 night): GHL's upsert also matches on the phone, so a second person signing
    // up with a number already on another contact was MERGED into that contact (its tags were already there, so the
    // confirmation never fired, and its name/fields were overwritten). Now: if nobody has this email yet but somebody
    // else has this phone, the new registrant becomes their own contact WITHOUT the phone on it (the number is kept in
    // pns_phone_raw, tag pns2027-shared-phone). Lookups that fail leave today's behaviour untouched.
    let sharedPhone = false;
    if (contact.phone) {
      try {
        const own = await api.findBy('email', r.email);
        if (!own) {
          const other = await api.findBy('phone', contact.phone);
          sharedPhone = !!(other && other.email !== r.email);
        }
      } catch (e) { console.error('register: duplicate lookup failed, plain upsert -', e.message); }
    }
    if (sharedPhone) {
      delete contact.phone;
      contact.customFields = ghl.customFields(ids, Object.assign({}, values, { pns_phone_raw: r.phone }), ghl.AD_SET_KEYS);
    }
    let c;
    try {
      c = await api.upsert(contact);
    } catch (e) {
      // A value GHL won't accept (phone, time zone, country) must never cost us the lead:
      // retry once with only name + email + our fields (the phone is kept in pns_phone_raw).
      const optional = ['phone', 'timezone', 'country'].filter(k => contact[k]);
      if (!optional.length || !(e.status >= 400 && e.status < 500 && e.status !== 429)) throw e;
      console.error('register: GHL rejected the contact, retrying without', optional.join('/'), '-', e.message);
      optional.forEach(k => { delete contact[k]; });
      contact.customFields = ghl.customFields(ids, Object.assign({}, values, { pns_phone_raw: r.phone || r.phone_raw }), ghl.AD_SET_KEYS);
      c = await api.upsert(contact);
    }

    if (c.email && c.email !== r.email) console.error('register: GHL merged', r.email, 'into another contact', c.id); // should not happen any more; worth knowing if it does
    // New registrant = the contact did not carry pns2027-registered before this request (GHL's own "new" flag is true
    // for a brand-new contact; a contact that existed without the tag, e.g. a lead or an imported person, counts as new
    // too). Meta's CompleteRegistration (server + browser) is sent only for these, never for a repeat sign-up.
    const isNew = !!c.isNew || !c.tags.includes('pns2027-registered');
    if (onContact) { try { onContact({ isNew }); } catch (e) { /* never blocks */ } }
    const tags = ['pns2027', 'pns2027-registered']
      .concat(r.sms_consent ? ['pns2027-sms-optin'] : [], r.sms_offers_consent ? ['pns2027-sms-offers'] : [], r.whatsapp_consent ? ['pns2027-whatsapp-optin'] : [], r.internal ? ['pns2027-internal'] : [],
        sharedPhone ? ['pns2027-shared-phone'] : []);
    const jobs = [api.addTags(c.id, tags)];

    // The ad behind the FIRST sign-up, pns_first_*, written once and never overwritten. Two ways in:
    //  - a first sign-up (no pns2027-registered tag yet): written straight away;
    //  - a REPEAT sign-up that carries a source while the contact's pns_first_* are still empty (Viktor's audit, Dec 29: the
    //    first visit came in untagged, so empty values were skipped and the later tagged visit never filled them): one
    //    GET to check, then written. Costs nothing on untagged repeats.
    const firstFields = {
      pns_first_utm_source: r.utm_source, pns_first_utm_medium: r.utm_medium, pns_first_utm_campaign: r.utm_campaign,
      pns_first_utm_content: r.utm_content, pns_first_utm_term: r.utm_term, pns_first_utm_id: r.utm_id, pns_first_registered_at: r.registered_at,
      pns_first_ad_id: r.ad_id, pns_first_adset_id: r.adset_id, pns_first_placement: r.placement, pns_first_landing_page: r.page_url,
    };
    const hasSource = !!(r.utm_source || r.utm_id || r.ad_id || r.fbclid);
    if (!c.tags.includes('pns2027-registered')) {
      jobs.push(api.updateFields(c.id, ghl.customFields(ids, firstFields)));
    } else if (hasSource) {
      jobs.push(api.getContact(c.id, ids).then(g => {
        const F = g.fields || {};
        if (F.pns_first_utm_source || F.pns_first_utm_id || F.pns_first_ad_id) return {};
        return api.updateFields(c.id, ghl.customFields(ids, Object.assign({}, firstFields, { pns_first_registered_at: F.pns_first_registered_at || r.registered_at })));
      }).catch(e => { console.warn('register: first-source fill skipped for', r.email, '-', e.message); return {}; })); // never fails the sign-up
    }

    // Confirmation email: once per contact, ever (tag), plus a same-container guard against double taps.
    const last = recentEmails.get(r.email);
    if (env.SEND_CONFIRMATION_EMAIL === '1' && !c.tags.includes('pns2027-confirmation-sent') && !(last && Date.now() - last < 10 * 60e3)) {
      recentEmails.set(r.email, Date.now());
      jobs.push(api.sendEmail(c.id, email.render({ first_name: r.first_name, email: r.email }))
        .then(() => api.addTags(c.id, ['pns2027-confirmation-sent']))
        .catch(e => { recentEmails.delete(r.email); throw e; }));
    }
    const res = await Promise.allSettled(jobs);
    const bad = res.filter(x => x.status === 'rejected');
    bad.forEach(x => console.error('register: GHL step failed for', r.email, '-', x.reason && x.reason.message));
    return bad.length ? 'failed' : 'ok';
  } catch (e) {
    console.error('register: GHL (PNS) failed for', r.email, '-', e.message);
    if (r.event === 'registration') await alertFailure(r, 'ghl: ' + String(e.message || e).slice(0, 200), env);
    return 'failed';
  }
}

// A sign-up GHL did not take (the browser still has the Netlify Forms backup row) must not fail silently (Viktor, Dec 30):
// one row in the Netlify form "register-alert" (declared in index.html) with the time, the reason and a hash of the
// email (never the address), plus the function log. The Netlify form notification (email to the team) is set in the
// Netlify UI / API by Charles or the PM. Never blocks the response.
async function alertFailure(r, reason, env) {
  try {
    const base = env.DEPLOY_PRIME_URL || env.URL || 'https://preparednotscared.org';
    const body = new URLSearchParams({ 'form-name': 'register-alert', at: new Date().toISOString(), event: r.event, reason,
      email_hash: crypto.createHash('sha256').update(String(r.email || '')).digest('hex').slice(0, 16), page_url: String(r.page_url || '').slice(0, 300) });
    const res = await fetch(base + '/', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: body.toString(), signal: AbortSignal.timeout(2500) });
    console.error('register: ALERT raised (register-alert form)', res.status, reason);
  } catch (e) { console.error('register: alert post failed', e.message); }
}

// ---- 3) CDR sub-account (backup texting number). ALL must be true: flag on, token set, SMS consent given,
// and the consent version names CDR (sms_v3 and sms_v4_* name PRGN only, so CDR may not text those people).
function cdrAllowed(r, env) {
  return env.CDR_SYNC_ENABLED === '1' && !!env.GHL_PIT_CDR && r.sms_consent === true
    && /cdr/i.test(r.sms_consent_version || '');
}
async function cdrChain(r, env, deadline) {
  if (r.event !== 'registration' || !cdrAllowed(r, env)) return 'skipped';
  const api = ghl.client({ token: env.GHL_PIT_CDR, locationId: env.GHL_CDR_LOCATION_ID || CDR_LOCATION_DEFAULT, deadline });
  try {
    const ids = await safeFieldIds(api);
    const values = Object.assign(consentValues({ sms_consent: true, sms_consent_at: r.sms_consent_at, sms_consent_text: r.sms_consent_text, sms_consent_version: r.sms_consent_version }),
      { pns_registered_at: r.registered_at, pns_landing_page: r.page_url });
    const c = await api.upsert(Object.assign(contactBase(r), { customFields: ghl.customFields(ids, values) }));
    await api.addTags(c.id, ['pns2027-sms-optin']);
    return 'ok';
  } catch (e) {
    console.error('register: GHL (CDR) failed for', r.email, '-', e.message);
    return 'failed';
  }
}

exports.handler = async function (event) {
  if (event.httpMethod !== 'POST') return json(405, { ok: false, error: 'method' });
  let d;
  try { d = JSON.parse(event.body || '{}'); } catch { return json(400, { ok: false, error: 'json' }); }
  if (!d || typeof d !== 'object') return json(400, { ok: false, error: 'json' });
  if (d.company) return json(200, { ok: true }); // honeypot: pretend it worked, send nothing

  const r = normalize(d);
  if (!ALLOWED_EVENTS.includes(r.event)) return json(400, { ok: false, error: 'event' });
  if (!EMAIL_RE.test(r.email)) return json(400, { ok: false, error: 'email' });
  if (r.event === 'registration' && !r.first_name) return json(400, { ok: false, error: 'name' });
  if (r.event === 'score_completed' && !r.score.ok) return json(400, { ok: false, error: 'score' });
  if (r.event === 'messaging_optin' && !(r.phone && (r.sms_consent || r.sms_offers_consent || r.whatsapp_consent))) return json(400, { ok: false, error: 'consent' });

  const env = process.env;
  const deadline = Date.now() + CHAIN_BUDGET_MS;
  // Meta CompleteRegistration starts the moment GHL has answered the upsert (not after the whole chain), and only for a
  // NEW registrant. No GHL answer (GHL off, failed before the upsert) = no Meta event: better a missed event than a
  // duplicate for someone already registered (Viktor, Dec 30).
  let isNew;
  let metaPromise = Promise.resolve('skipped');
  let settleMeta = () => {};
  const metaGate = new Promise(res => { settleMeta = res; });
  if (r.event === 'registration') metaPromise = metaGate.then(info => (info && info.isNew ? meta.sendCompleteRegistration(r, event.headers || {}, env) : 'skipped'));
  const ghlPromise = pnsChain(r, env, deadline, info => { isNew = info.isNew; settleMeta(info); }).then(st => { settleMeta(null); return st; });
  const [ghlStatus, metaStatus, cdrStatus] = await Promise.all([ghlPromise, metaPromise, cdrChain(r, env, deadline)]);
  // meta_datasets: per dataset 'ok' / 'failed' / 'ready' (configured) / 'no token' (waiting for its token), only when a send was attempted.
  const metaDatasets = r.event === 'registration' && metaStatus !== 'skipped' ? meta.lastResults : undefined;
  return json(200, { ok: true, ghl: ghlStatus, new: r.event === 'registration' ? isNew : undefined, meta: metaStatus, meta_datasets: metaDatasets, cdr: cdrStatus });
};

exports._test = { normalize, cdrAllowed, recentEmails, scoreFrom };
