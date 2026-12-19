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

const PNS_LOCATION_DEFAULT = 'TVXBIkNqrQ4ZS0UvnoKk';
const CDR_LOCATION_DEFAULT = 'DFP2ZxMAUJBlGkoQlwyI';
const ALLOWED_EVENTS = ['registration', 'vip_checkout_started', 'score_completed', 'messaging_optin'];
// Readiness Score codes (site/funnel/score-content.js). Anything else is refused, so tags stay a known set.
const SCORE_BANDS = ['just_starting', 'partway', 'well_on_way'];
const SCORE_AREAS = ['plan', 'water', 'power', 'food'];
const E164 = /^\+[1-9]\d{7,14}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const CHAIN_BUDGET_MS = 8000;
const recentEmails = new Map(); // email -> time sent, per warm container (stops double-tap double sends)

const json = (statusCode, obj) => ({ statusCode, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }, body: JSON.stringify(obj) });
const str = (v, max) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, max);
const truthy = v => v === true || v === 'true';

// Clean, bounded copy of what the browser sent. Consent text + version are stored exactly as sent.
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
    page_url: String(d.page_url || '').slice(0, 1000),
    registered_at: str(d.registered_at, 40) || new Date().toISOString(),
    hero_variant: str(d.hero_variant, 20),
    meta_event_id: str(d.meta_event_id, 99),
    fbp: str(d.fbp, 200), fbc: str(d.fbc, 500),
    internal: truthy(d.internal),
  };
  ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'fbclid'].forEach(k => { out[k] = str(d[k], 300); });
  if (out.event === 'score_completed') {
    out.score = {
      version: str(d.score_version, 20), band: str(d.score_band, 20), start: str(d.score_start_area, 20),
      areas: str(d.score_areas, 200), answers: str(d.score_answers, 2000), at: str(d.score_at, 40) || new Date().toISOString(),
      home_type: str(d.home_type, 40), adults: str(d.adults, 10), children: str(d.children, 10), household_ticks: str(d.household_ticks, 120), prep_budget: str(d.prep_budget, 20),
    };
  }
  // Messaging consent needs a usable number; otherwise it is recorded as not given.
  for (const ch of ['sms', 'whatsapp']) {
    const yes = truthy(d[ch + '_consent']) && !!phone;
    out[ch + '_consent'] = yes;
    out[ch + '_consent_at'] = yes ? (str(d[ch + '_consent_at'], 40) || new Date().toISOString()) : '';
    out[ch + '_consent_version'] = yes ? str(d[ch + '_consent_version'], 40) : '';
    out[ch + '_consent_text'] = yes ? str(d[ch + '_consent_text'], 1500) : '';
  }
  return out;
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
// Each consent keeps the page it was given on (the sign-up page, or /confirmed for the second chance).
function consentValues(r) {
  const v = {};
  if (r.sms_consent) Object.assign(v, { pns_sms_consent: 'true', pns_sms_consent_at: r.sms_consent_at, pns_sms_consent_text: r.sms_consent_text, pns_sms_consent_version: r.sms_consent_version, pns_sms_consent_page: r.page_url });
  if (r.whatsapp_consent) Object.assign(v, { pns_whatsapp_consent: 'true', pns_whatsapp_consent_at: r.whatsapp_consent_at, pns_whatsapp_consent_text: r.whatsapp_consent_text, pns_whatsapp_consent_version: r.whatsapp_consent_version, pns_whatsapp_consent_page: r.page_url });
  return v;
}

async function safeFieldIds(api) {
  try { return await api.fieldIds(); } catch (e) { console.error('register: custom fields lookup failed', e.message); return {}; }
}

// ---- 1) PNS sub-account ----
async function pnsChain(r, env, deadline) {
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
      // Readiness Score: email (+ first name) and the score fields only. No phone, no email, no Meta, no CDR.
      const sc = r.score;
      const ids = await safeFieldIds(api);
      const contact = { email: r.email, customFields: ghl.customFields(ids, {
        pns_score_version: sc.version, pns_score_band: sc.band, pns_score_start_area: sc.start, pns_score_areas: sc.areas,
        pns_score_answers: sc.answers, pns_home_type: sc.home_type, pns_adults: sc.adults, pns_children: sc.children,
        pns_household_ticks: sc.household_ticks, pns_prep_budget: sc.prep_budget, pns_score_at: sc.at,
      }) };
      if (r.first_name) contact.firstName = r.first_name;
      const c = await api.upsert(contact);
      await api.addTags(c.id, ['pns2027-score-done', 'pns2027-score-' + sc.band.replace(/_/g, '-'), 'pns2027-start-' + sc.start]
        .concat(r.internal ? ['pns2027-internal'] : []));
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
      await api.addTags(c.id, [].concat(r.sms_consent ? ['pns2027-sms-optin'] : [], r.whatsapp_consent ? ['pns2027-whatsapp-optin'] : [],
        ['pns2027-optin-thankyou'], r.internal ? ['pns2027-internal'] : []));
      return 'ok';
    }
    const ids = await safeFieldIds(api);
    const values = Object.assign(consentValues(r), {
      pns_phone_raw: r.phone ? '' : r.phone_raw, pns_phone_country: r.phone_country,
      pns_utm_source: r.utm_source, pns_utm_medium: r.utm_medium, pns_utm_campaign: r.utm_campaign,
      pns_utm_content: r.utm_content, pns_utm_term: r.utm_term, pns_fbclid: r.fbclid,
      pns_landing_page: r.page_url, pns_registered_at: r.registered_at, pns_hero_variant: r.hero_variant,
    });
    const contact = Object.assign(contactBase(r), { customFields: ghl.customFields(ids, values, ghl.AD_SET_KEYS) }); // no tags here: upsert would replace them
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

    const tags = ['pns2027', 'pns2027-registered']
      .concat(r.sms_consent ? ['pns2027-sms-optin'] : [], r.whatsapp_consent ? ['pns2027-whatsapp-optin'] : [], r.internal ? ['pns2027-internal'] : []);
    const jobs = [api.addTags(c.id, tags)];

    // First sign-up for this contact (no pns2027-registered tag yet): also store its ad in the pns_first_* fields,
    // which later sign-ups never overwrite. Ads are judged on buyers, joined to purchases by email.
    if (!c.tags.includes('pns2027-registered')) {
      jobs.push(api.updateFields(c.id, ghl.customFields(ids, {
        pns_first_utm_source: r.utm_source, pns_first_utm_medium: r.utm_medium, pns_first_utm_campaign: r.utm_campaign,
        pns_first_utm_content: r.utm_content, pns_first_utm_term: r.utm_term, pns_first_registered_at: r.registered_at,
      })));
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
    return 'failed';
  }
}

// ---- 3) CDR sub-account (backup texting number). ALL must be true: flag on, token set, SMS consent given,
// and the consent version is not sms_v3 (sms_v3 names PRGN only, so CDR may not text those people).
function cdrAllowed(r, env) {
  return env.CDR_SYNC_ENABLED === '1' && !!env.GHL_PIT_CDR && r.sms_consent === true
    && !!r.sms_consent_version && r.sms_consent_version !== 'sms_v3';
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
  if (r.event === 'score_completed' && (!SCORE_BANDS.includes(r.score.band) || !SCORE_AREAS.includes(r.score.start))) return json(400, { ok: false, error: 'score' });
  if (r.event === 'messaging_optin' && !(r.phone && (r.sms_consent || r.whatsapp_consent))) return json(400, { ok: false, error: 'consent' });

  const env = process.env;
  const deadline = Date.now() + CHAIN_BUDGET_MS;
  const [ghlStatus, metaStatus, cdrStatus] = await Promise.all([
    pnsChain(r, env, deadline),
    r.event === 'registration' ? meta.sendCompleteRegistration(r, event.headers || {}, env) : 'skipped',
    cdrChain(r, env, deadline),
  ]);
  return json(200, { ok: true, ghl: ghlStatus, meta: metaStatus, cdr: cdrStatus });
};

exports._test = { normalize, cdrAllowed, recentEmails };
