#!/usr/bin/env node
// Creates the pns_* contact custom fields the register function writes, in one GHL sub-account.
// Dry run by default (only lists); --apply creates the missing ones. Never prints the token.
//
//   node scripts/ghl-setup-fields.js --location TVXBIkNqrQ4ZS0UvnoKk                       (PNS, token from $GHL_PIT_PNS)
//   node scripts/ghl-setup-fields.js --location DFP2ZxMAUJBlGkoQlwyI --token-env GHL_PIT_CDR --apply
//
// Token scopes needed: locations/customFields.readonly + locations/customFields.write.
const { FIELD_KEYS, LARGE_TEXT_KEYS, NUMBER_KEYS, BASE, VERSION } = require('../netlify/functions/lib/ghl');

function arg(name, def) {
  const i = process.argv.indexOf(name);
  return i !== -1 && process.argv[i + 1] && !process.argv[i + 1].startsWith('--') ? process.argv[i + 1] : def;
}
const apply = process.argv.includes('--apply');
const location = arg('--location', '');
const tokenEnv = arg('--token-env', 'GHL_PIT_PNS');
const token = process.env[tokenEnv];

if (!location) { console.error('Missing --location <locationId>'); process.exit(2); }
if (!token) { console.error(`Env var ${tokenEnv} is not set (pass --token-env <NAME> to use another one).`); process.exit(2); }

async function call(method, path, body) {
  const r = await fetch(BASE + path, {
    method,
    headers: { Authorization: `Bearer ${token}`, Version: VERSION, Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(15000),
  });
  const text = await r.text();
  if (!r.ok) throw new Error(`${method} ${path} -> ${r.status} ${text.slice(0, 300)}`);
  return text ? JSON.parse(text) : {};
}

(async () => {
  console.log(`Location ${location} · token from $${tokenEnv} · ${apply ? 'APPLY (creating missing fields)' : 'DRY RUN (add --apply to create)'}`);
  const j = await call('GET', `/locations/${encodeURIComponent(location)}/customFields?model=contact`);
  const byKey = new Map((j.customFields || []).map(f => [f.fieldKey, f]));
  let missing = 0, created = 0, problems = 0;
  for (const key of FIELD_KEYS) {
    const fk = 'contact.' + key;
    if (byKey.has(fk)) { console.log(`  exists        ${fk}  (id ${byKey.get(fk).id}, ${byKey.get(fk).dataType})`); continue; }
    missing++;
    const dataType = LARGE_TEXT_KEYS.includes(key) ? 'LARGE_TEXT' : NUMBER_KEYS.includes(key) ? 'NUMERICAL' : 'TEXT';
    if (!apply) { console.log(`  would create  ${fk}  (${dataType})`); continue; }
    try {
      // GHL derives the fieldKey from the name, so the name is the key itself.
      const res = await call('POST', `/locations/${encodeURIComponent(location)}/customFields`, { name: key, dataType, model: 'contact' });
      const f = res.customField || res;
      if (f.fieldKey !== fk) { problems++; console.log(`  created, BUT key is ${f.fieldKey} (expected ${fk}): rename it in GHL`); }
      else { created++; console.log(`  created       ${fk}  (id ${f.id})`); }
    } catch (e) {
      problems++;
      console.log(`  FAILED        ${fk}: ${e.message}`);
    }
  }
  console.log(`Done: ${FIELD_KEYS.length - missing} exist, ${missing} missing${apply ? `, ${created} created, ${problems} problems` : ''}.`);
  process.exit(problems ? 1 : 0);
})().catch(e => { console.error('Error:', e.message); process.exit(1); });
