// Mocked fetch: routes by method + URL, records every call.
function mockFetch(routes) {
  const calls = [];
  const fn = async (url, opts = {}) => {
    const method = opts.method || 'GET';
    const body = opts.body ? JSON.parse(opts.body) : undefined;
    calls.push({ method, url: String(url), body, headers: opts.headers || {} });
    for (const [pattern, handler] of routes) {
      const [m, re] = pattern;
      if (m === method && re.test(String(url))) {
        const out = await handler({ method, url: String(url), body, calls });
        if (out instanceof Error) throw out;
        const status = out.status || 200;
        return { ok: status >= 200 && status < 300, status, text: async () => JSON.stringify(out.json || {}) };
      }
    }
    throw new Error('unmocked fetch ' + method + ' ' + url);
  };
  fn.calls = calls;
  return fn;
}

// A GHL that knows two of the custom fields and has a contact with the given existing tags.
function ghlRoutes({ existingTags = [], upsertStatus = 200, isNew = true, emailStatus = 200, prefix = '' } = {}) {
  return [
    [['GET', /\/locations\/[^/]+\/customFields/], () => ({ json: { customFields: [
      { id: prefix + 'f_sms', fieldKey: 'contact.pns_sms_consent' },
      { id: prefix + 'f_sms_v', fieldKey: 'contact.pns_sms_consent_version' },
      { id: prefix + 'f_sms_page', fieldKey: 'contact.pns_sms_consent_page' },
      { id: prefix + 'f_wa', fieldKey: 'contact.pns_whatsapp_consent' },
      { id: prefix + 'f_wa_page', fieldKey: 'contact.pns_whatsapp_consent_page' },
      { id: prefix + 'f_raw', fieldKey: 'contact.pns_phone_raw' },
      { id: prefix + 'f_utm', fieldKey: 'contact.pns_utm_source' },
      { id: prefix + 'f_page', fieldKey: 'contact.pns_landing_page' },
      { id: prefix + 'f_utm_content', fieldKey: 'contact.pns_utm_content' },
      { id: prefix + 'f_utm_campaign', fieldKey: 'contact.pns_utm_campaign' },
      { id: prefix + 'f_first_content', fieldKey: 'contact.pns_first_utm_content' },
      { id: prefix + 'f_first_at', fieldKey: 'contact.pns_first_registered_at' },
      { id: prefix + 'f_band', fieldKey: 'contact.pns_score_band' },
      { id: prefix + 'f_answers', fieldKey: 'contact.pns_score_answers' },
      { id: prefix + 'f_home', fieldKey: 'contact.pns_home_type' },
      { id: prefix + 'f_adults', fieldKey: 'contact.pns_adults' },
      { id: prefix + 'f_children', fieldKey: 'contact.pns_children' },
      { id: prefix + 'f_ticks', fieldKey: 'contact.pns_household_ticks' },
    ] } })],
    [['POST', /\/contacts\/upsert$/], ({ body }) => (upsertStatus === 200
      ? { json: { new: isNew, contact: { id: prefix + 'c1', tags: existingTags, locationId: body.locationId } } }
      : { status: upsertStatus, json: { message: 'boom' } })],
    [['POST', /\/contacts\/[^/]+\/tags$/], () => ({ json: { tags: [] } })],
    [['PUT', /\/contacts\/[^/?]+$/], () => ({ json: { succeded: true } })],
    [['POST', /\/conversations\/messages$/], () => ({ status: emailStatus, json: { messageId: 'm1' } })],
    [['POST', /graph\.facebook\.com/], () => ({ json: { events_received: 1 } })],
  ];
}

function reg(over = {}) {
  return Object.assign({
    first_name: 'Test', last_name: 'Person', full_name: 'Test Person', email: 'Test@Example.com',
    phone: '+15550100101', phone_raw: '(555) 010-0101', phone_country: 'us', timezone: 'America/Chicago',
    page_url: 'https://preparednotscared.org/?utm_source=meta', utm_source: 'meta', registered_at: '2026-12-15T10:00:00.000Z',
    meta_event_id: 'reg_abc', sms_consent: false, whatsapp_consent: false, internal: false,
  }, over);
}

function post(handler, body, headers = {}) {
  return handler({ httpMethod: 'POST', body: JSON.stringify(body), headers: Object.assign({ 'user-agent': 'UA', 'x-nf-client-connection-ip': '1.2.3.4' }, headers) })
    .then(r => ({ statusCode: r.statusCode, body: JSON.parse(r.body) }));
}

module.exports = { mockFetch, ghlRoutes, reg, post };
