// GoHighLevel API v2 client (Private Integration token). Used by the register function.
// Never logs tokens. Every call: <=3 s timeout, one retry on 429/5xx/network, all inside a shared deadline
// so the whole chain stays well under Netlify's 10 s function limit.
const BASE = 'https://services.leadconnectorhq.com';
const VERSION = '2021-07-28';

// Custom fields the funnel writes (contact.<key>). scripts/ghl-setup-fields.js creates them.
const FIELD_KEYS = [
  'pns_sms_consent', 'pns_sms_consent_at', 'pns_sms_consent_text', 'pns_sms_consent_version', 'pns_sms_consent_page',
  'pns_sms_events_consent', 'pns_sms_events_consent_at', 'pns_sms_events_consent_text', 'pns_sms_events_consent_version', 'pns_sms_events_consent_page',
  'pns_sms_offers_consent', 'pns_sms_offers_consent_at', 'pns_sms_offers_consent_text', 'pns_sms_offers_consent_version', 'pns_sms_offers_consent_page',
  'pns_whatsapp_consent', 'pns_whatsapp_consent_at', 'pns_whatsapp_consent_text', 'pns_whatsapp_consent_version', 'pns_whatsapp_consent_page',
  'pns_phone_raw', 'pns_phone_country',
  'pns_utm_source', 'pns_utm_medium', 'pns_utm_campaign', 'pns_utm_content', 'pns_utm_term', 'pns_fbclid',
  'pns_landing_page', 'pns_registered_at', 'pns_hero_variant',
  // The ad behind the contact's FIRST sign-up. Written once; the pns_utm_* fields above follow the latest sign-up.
  'pns_first_utm_source', 'pns_first_utm_medium', 'pns_first_utm_campaign', 'pns_first_utm_content', 'pns_first_utm_term',
  'pns_first_registered_at',
  // Exact ad (Viktor, Dec 29): Meta's {{ad.id}} / {{adset.id}} / {{placement}} URL parameters. Latest + first sign-up.
  'pns_ad_id', 'pns_adset_id', 'pns_placement', 'pns_utm_id', 'pns_first_ad_id', 'pns_first_adset_id', 'pns_first_placement', 'pns_first_utm_id', 'pns_first_landing_page',
  // Buyers (Whop webhook): the latest paid order, plus one timestamp per product tier.
  'pns_buy_product', 'pns_buy_amount', 'pns_buy_at', 'pns_buy_payment_id', 'pns_vip_paid_at', 'pns_pack_paid_at',
  'pns_vip_amount', 'pns_vip_payment_id', 'pns_pack_amount', 'pns_pack_payment_id',
  // Readiness Score v2 (rs_v2_stella30, Dr. Stella's 30 questions). Codes: top of site/funnel/score-content.js.
  // pns_rs_answers = the 30 answers (0-4) in her order, "4,3,1,...". pns_rs_area_N = area N's % (her area order).
  'pns_rs_version', 'pns_rs_pct', 'pns_rs_band',
  'pns_rs_area_1', 'pns_rs_area_2', 'pns_rs_area_3', 'pns_rs_area_4', 'pns_rs_area_5',
  'pns_rs_area_6', 'pns_rs_area_7', 'pns_rs_area_8', 'pns_rs_area_9', 'pns_rs_area_10',
  'pns_rs_lowest_area', 'pns_rs_night', 'pns_rs_priority_count', 'pns_rs_answers', 'pns_rs_at',
  // "About your household" (not scored). Multi-answer ones are comma-separated codes.
  'pns_rs_home', 'pns_rs_people', 'pns_rs_depends', 'pns_rs_worry', 'pns_rs_held_back', 'pns_rs_budget', 'pns_rs_ready', 'pns_rs_trained',
];
// Created as NUMERICAL (so a smart list can filter "less than 50"); everything else is TEXT unless in LARGE_TEXT_KEYS.
const NUMBER_KEYS = ['pns_rs_pct', 'pns_rs_area_1', 'pns_rs_area_2', 'pns_rs_area_3', 'pns_rs_area_4', 'pns_rs_area_5',
  'pns_rs_area_6', 'pns_rs_area_7', 'pns_rs_area_8', 'pns_rs_area_9', 'pns_rs_area_10', 'pns_rs_night', 'pns_rs_priority_count'];
const LARGE_TEXT_KEYS = ['pns_sms_consent_text', 'pns_whatsapp_consent_text', 'pns_sms_consent_page', 'pns_whatsapp_consent_page', 'pns_sms_offers_consent_text', 'pns_sms_offers_consent_page', 'pns_sms_events_consent_text', 'pns_sms_events_consent_page', 'pns_landing_page', 'pns_first_landing_page'];

const sleep = ms => new Promise(r => setTimeout(r, ms));

class GhlError extends Error {
  constructor(msg, status) { super(msg); this.status = status; }
}

function client({ token, locationId, deadline }) {
  async function call(method, path, body) {
    for (let attempt = 0; attempt < 2; attempt++) {
      const left = deadline - Date.now();
      if (left < 400) throw new GhlError(`GHL ${method} ${path}: out of time`);
      let r;
      try {
        r = await fetch(BASE + path, {
          method,
          headers: { Authorization: `Bearer ${token}`, Version: VERSION, Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}) },
          body: body ? JSON.stringify(body) : undefined,
          signal: AbortSignal.timeout(Math.min(3000, left)),
        });
      } catch (e) {
        if (attempt === 0 && deadline - Date.now() > 1500) { await sleep(300); continue; }
        throw new GhlError(`GHL ${method} ${path}: ${e.name === 'TimeoutError' ? 'timeout' : e.message}`);
      }
      const text = await r.text();
      if (r.ok) { try { return text ? JSON.parse(text) : {}; } catch { return {}; } }
      if ((r.status === 429 || r.status >= 500) && attempt === 0 && deadline - Date.now() > 1500) { await sleep(400); continue; }
      throw new GhlError(`GHL ${method} ${path}: ${r.status} ${text.slice(0, 300)}`, r.status);
    }
  }

  return {
    call,
    locationId,
    // Map of fieldKey ("contact.pns_utm_source") -> field id, cached per warm container for 10 minutes.
    async fieldIds() {
      const hit = fieldCache.get(locationId);
      if (hit && Date.now() - hit.at < 10 * 60e3) return hit.map;
      const j = await call('GET', `/locations/${encodeURIComponent(locationId)}/customFields?model=contact`);
      const map = {};
      (j.customFields || []).forEach(f => { if (f.fieldKey && f.id) map[f.fieldKey] = f.id; });
      fieldCache.set(locationId, { at: Date.now(), map });
      return map;
    },
    async upsert(contact) {
      const j = await call('POST', '/contacts/upsert', Object.assign({ locationId }, contact));
      const c = j.contact || {};
      const id = c.id || c._id;
      if (!id) throw new GhlError('GHL upsert: no contact id in response');
      return { id, isNew: !!j.new, email: String(c.email || '').toLowerCase(), tags: Array.isArray(c.tags) ? c.tags.map(t => String(t).toLowerCase()) : [] };
    },
    // Who already owns this email / phone in the location (null = nobody). Uses GHL's duplicate lookup, then the
    // search endpoint as a fallback. Any failure throws; callers treat that as "unknown" and keep going.
    async findBy(field, value) {
      const q = field === 'email' ? `email=${encodeURIComponent(value)}` : `number=${encodeURIComponent(value)}`;
      let c = null;
      try {
        const j = await call('GET', `/contacts/search/duplicate?locationId=${encodeURIComponent(locationId)}&${q}`);
        c = j && j.contact ? j.contact : null;
      } catch (e) {
        if (e.status !== 404 && e.status !== 400 && e.status !== 422) throw e;
        const j = await call('POST', '/contacts/search', { locationId, pageLimit: 1, filters: [{ field, operator: 'eq', value }] });
        c = j && Array.isArray(j.contacts) && j.contacts[0] ? j.contacts[0] : null;
      }
      if (!c) return null;
      const id = c.id || c._id;
      return id ? { id, email: String(c.email || '').toLowerCase(), phone: String(c.phone || '') } : null;
    },
    updateFields(contactId, customFields) {
      return customFields.length ? call('PUT', `/contacts/${encodeURIComponent(contactId)}`, { customFields }) : Promise.resolve({});
    },
    addTags(contactId, tags) { return call('POST', `/contacts/${encodeURIComponent(contactId)}/tags`, { tags }); },
    // The contact as GHL holds it: { tags: [...lowercase], fields: { pns_utm_campaign: '...', ... } } (our keys only, via the id map).
    async getContact(contactId, ids) {
      const j = await call('GET', `/contacts/${encodeURIComponent(contactId)}`);
      const c = (j && j.contact) || {};
      const byId = {}; Object.keys(ids || {}).forEach(k => { byId[ids[k]] = k.replace(/^contact\./, ''); });
      const fields = {};
      (c.customFields || []).forEach(x => { const k = byId[x.id]; if (k && x.value != null && x.value !== '') fields[k] = String(x.value); });
      return { id: c.id || contactId, tags: Array.isArray(c.tags) ? c.tags.map(t => String(t).toLowerCase()) : [], fields };
    },
    sendEmail(contactId, { from, subject, html, text }) {
      return call('POST', '/conversations/messages', { type: 'Email', contactId, emailFrom: from, subject, html, message: text });
    },
  };
}
const fieldCache = new Map();

// { key: value } -> [{ id, field_value }] for the fields that exist in this location (unknown keys are skipped).
// Empty values are left out (GHL keeps whatever is there), EXCEPT keys listed in `clear`, which are sent as ''
// so GHL blanks them: used for the ad set, which must always come from one visit.
function customFields(ids, values, clear = []) {
  return Object.keys(values)
    .filter(k => ids['contact.' + k] && ((values[k] !== '' && values[k] != null) || clear.includes(k)))
    .map(k => ({ id: ids['contact.' + k], field_value: values[k] == null ? '' : String(values[k]) }));
}

// The latest sign-up's ad. Written as one set every time (missing ones blanked), so utm_campaign and
// utm_content can never come from two different ads (Accounts' check, Dec 18).
const AD_SET_KEYS = ['pns_utm_source', 'pns_utm_medium', 'pns_utm_campaign', 'pns_utm_content', 'pns_utm_term', 'pns_utm_id', 'pns_fbclid', 'pns_ad_id', 'pns_adset_id', 'pns_placement'];

module.exports = { client, customFields, AD_SET_KEYS, FIELD_KEYS, LARGE_TEXT_KEYS, NUMBER_KEYS, GhlError, BASE, VERSION, _fieldCache: fieldCache };
