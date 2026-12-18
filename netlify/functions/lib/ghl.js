// GoHighLevel API v2 client (Private Integration token). Used by the register function.
// Never logs tokens. Every call: <=3 s timeout, one retry on 429/5xx/network, all inside a shared deadline
// so the whole chain stays well under Netlify's 10 s function limit.
const BASE = 'https://services.leadconnectorhq.com';
const VERSION = '2021-07-28';

// Custom fields the funnel writes (contact.<key>). scripts/ghl-setup-fields.js creates them.
const FIELD_KEYS = [
  'pns_sms_consent', 'pns_sms_consent_at', 'pns_sms_consent_text', 'pns_sms_consent_version', 'pns_sms_consent_page',
  'pns_whatsapp_consent', 'pns_whatsapp_consent_at', 'pns_whatsapp_consent_text', 'pns_whatsapp_consent_version', 'pns_whatsapp_consent_page',
  'pns_phone_raw', 'pns_phone_country',
  'pns_utm_source', 'pns_utm_medium', 'pns_utm_campaign', 'pns_utm_content', 'pns_utm_term', 'pns_fbclid',
  'pns_landing_page', 'pns_registered_at', 'pns_hero_variant',
  // The ad behind the contact's FIRST sign-up. Written once; the pns_utm_* fields above follow the latest sign-up.
  'pns_first_utm_source', 'pns_first_utm_medium', 'pns_first_utm_campaign', 'pns_first_utm_content', 'pns_first_utm_term',
  'pns_first_registered_at',
  // Readiness Score (rs_v1_pack20). The result is words only. pns_score_answers is keyed by the Prepare Pack's
  // statement IDs ("w1a=2;w1b=0;...") so a buyer's first Pack score carries over; never shown to her as a number.
  'pns_score_version', 'pns_score_band', 'pns_score_start_area', 'pns_score_areas', 'pns_score_answers',
  'pns_home_type', 'pns_adults', 'pns_children', 'pns_household_ticks', 'pns_prep_budget', 'pns_score_at',
];
const LARGE_TEXT_KEYS = ['pns_sms_consent_text', 'pns_whatsapp_consent_text', 'pns_sms_consent_page', 'pns_whatsapp_consent_page', 'pns_landing_page', 'pns_score_answers'];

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
      return { id, isNew: !!j.new, tags: Array.isArray(c.tags) ? c.tags.map(t => String(t).toLowerCase()) : [] };
    },
    updateFields(contactId, customFields) {
      return customFields.length ? call('PUT', `/contacts/${encodeURIComponent(contactId)}`, { customFields }) : Promise.resolve({});
    },
    addTags(contactId, tags) { return call('POST', `/contacts/${encodeURIComponent(contactId)}/tags`, { tags }); },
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
const AD_SET_KEYS = ['pns_utm_source', 'pns_utm_medium', 'pns_utm_campaign', 'pns_utm_content', 'pns_utm_term', 'pns_fbclid'];

module.exports = { client, customFields, AD_SET_KEYS, FIELD_KEYS, LARGE_TEXT_KEYS, GhlError, BASE, VERSION, _fieldCache: fieldCache };
