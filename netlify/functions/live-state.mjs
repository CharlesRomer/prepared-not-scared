// The live-room switchboard for /live. Lets Charles change what everyone on /live sees WITHOUT a refresh or a deploy.
//   GET  /api/live            the current state (public; Netlify's CDN keeps one copy for 5 s, so a big crowd costs about
//                             one function call per 5 s per CDN location, not one per viewer)
//   POST /api/live            change it (header x-live-key = LIVE_CONTROL_KEY)
//   POST /api/live/beat       "I'm watching" from a SAMPLE of viewers, once a minute (public)
//   GET  /api/live/count      about how many are watching (key)
//   POST /api/live/question   a viewer's question (public)
//   GET  /api/live/questions  the questions, newest last (key; ?since=<last key> for only the new ones)
// State: video + when it shows (mode auto/on/off) + YouTube chat on/off + a notice + the offer button (optional time to
// appear) + a second button (the workbook).
// Netlify Blobs: store "live" for production, "live-preview" for every preview (tests never touch real viewers).
// No env var LIVE_CONTROL_KEY = changes switched off (503). Stored per viewer: a random id per tab for the count, and the
// question with the first name + email the person already gave us at sign-up (seen only on /live-control).
import { getStore } from '@netlify/blobs';
import { timingSafeEqual, createHash, randomBytes } from 'node:crypto';

const BTN = { on: false, url: '', label: '' };
export const EMPTY = { video: '', mode: 'auto', chat: true, alert: '', note: '', buy: { ...BTN, at: '' }, work: { ...BTN }, at: '' };
const YT = /^[A-Za-z0-9_-]{6,20}$/;
const str = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u001f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);

function button(d, prev, withTime) {
  const out = { ...BTN, ...prev };
  if (!d || typeof d !== 'object') return out;
  if ('url' in d) {
    const u = str(d.url, 500);
    if (u) { try { if (new URL(u).protocol !== 'https:') return null; } catch (e) { return null; } }
    out.url = u;
  }
  if ('label' in d) out.label = str(d.label, 40);
  if ('on' in d) out.on = d.on === true;
  if (withTime && 'at' in d) {
    const a = str(d.at, 40);
    if (a && isNaN(Date.parse(a))) return null;
    out.at = a ? new Date(a).toISOString() : '';
  }
  if (out.on && !out.url) return null; // a button that goes nowhere
  return out;
}

export function clean(input, prev) {
  const p = { ...EMPTY, ...(prev || {}) }, d = input && typeof input === 'object' ? input : {};
  const out = { ...p, at: new Date().toISOString() };
  if ('video' in d) { const v = str(d.video, 20); if (v && !YT.test(v)) return null; out.video = v; }
  if ('mode' in d) { if (!['auto', 'on', 'off'].includes(d.mode)) return null; out.mode = d.mode; }
  if ('chat' in d) out.chat = d.chat === true;
  if ('alert' in d) out.alert = str(d.alert, 160);
  if ('note' in d) out.note = str(d.note, 140);
  if ('buy' in d) { out.buy = button(d.buy, p.buy, true); if (!out.buy) return null; }
  if ('work' in d) { out.work = button(d.work, p.work, false); if (!out.work) return null; }
  return out;
}

export function cleanQuestion(d) {
  const text = str(d && d.text, 600);
  if (text.length < 3) return null;
  const email = str(d.email, 120).toLowerCase();
  return { text, name: str(d.name, 60), email: /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) ? email : '', night: str(d.night, 2) };
}

const same = (a, b) => { const h = x => createHash('sha256').update(String(x)).digest(); return timingSafeEqual(h(a), h(b)); };
const json = (body, status, extra) => new Response(JSON.stringify(body), {
  status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...(extra || {}) },
});
const minute = t => Math.floor(t / 60000);

export default async (req, context) => {
  const prod = !!(context && context.deploy && context.deploy.context === 'production');
  const room = prod ? 'real' : 'preview';
  const SAMPLE = prod ? 0.2 : 1; // share of viewers that send "I'm watching" (the count multiplies back up)
  const store = getStore({ name: prod ? 'live' : 'live-preview', consistency: 'strong' });
  const sub = new URL(req.url).pathname.replace(/^\/api\/live\/?/, '');
  const key = process.env.LIVE_CONTROL_KEY;
  const authed = () => !!key && same(req.headers.get('x-live-key') || '', key);
  const body = async () => { try { return await req.json(); } catch (e) { return null; } };

  if (sub === '' && req.method === 'GET') {
    const s = { ...EMPTY, ...((await store.get('state', { type: 'json' })) || {}) };
    return json({ ...s, room, sample: SAMPLE }, 200, {
      'Cache-Control': 'public, max-age=0, must-revalidate',
      'Netlify-CDN-Cache-Control': 'public, s-maxage=5, stale-while-revalidate=10',
    });
  }
  if (sub === 'beat' && req.method === 'POST') {
    const d = await body(); const v = str(d && d.v, 40);
    if (!/^[a-z0-9]{8,40}$/.test(v)) return json({ ok: false }, 400);
    await store.set('b/' + minute(Date.now()) + '/' + v, '1');
    return json({ ok: true }, 200);
  }
  if (sub === 'question' && req.method === 'POST') {
    const q = cleanQuestion(await body());
    if (!q) return json({ ok: false }, 400);
    const k = 'q/' + Date.now() + '-' + randomBytes(4).toString('hex');
    await store.setJSON(k, { ...q, t: new Date().toISOString() });
    return json({ ok: true }, 200);
  }
  // Everything below needs the key.
  if (!key) return json({ ok: false, error: 'off' }, 503);
  if (!authed()) return json({ ok: false, error: 'key' }, 401);

  if (sub === '' && req.method === 'POST') {
    const d = await body(); if (!d) return json({ ok: false, error: 'body' }, 400);
    const next = clean(d, await store.get('state', { type: 'json' }));
    if (!next) return json({ ok: false, error: 'bad' }, 400);
    await store.setJSON('state', next);
    return json({ ok: true, state: { ...next, room, sample: SAMPLE } }, 200);
  }
  if (sub === 'count' && req.method === 'GET') {
    const m = minute(Date.now()) - 1; // the last full minute
    let n = 0;
    for await (const page of store.list({ prefix: 'b/' + m + '/', paginate: true })) n += page.blobs.length;
    return json({ ok: true, watching: Math.round(n / SAMPLE), sampled: n, minute: new Date(m * 60000).toISOString() }, 200);
  }
  if (sub === 'questions' && req.method === 'GET') {
    const since = str(new URL(req.url).searchParams.get('since'), 60);
    const keys = [];
    for await (const page of store.list({ prefix: 'q/', paginate: true })) page.blobs.forEach(b => { if (!since || b.key > since) keys.push(b.key); });
    keys.sort();
    const take = keys.slice(-100);
    const items = await Promise.all(take.map(async k => ({ key: k, ...((await store.get(k, { type: 'json' })) || {}) })));
    return json({ ok: true, questions: items, total: keys.length }, 200);
  }
  return json({ ok: false }, 405);
};

export const config = { path: ['/api/live', '/api/live/*'] };
