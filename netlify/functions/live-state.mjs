// /api/live: the "live room" switchboard. Lets Charles change what everyone on /live sees WITHOUT a refresh or a deploy:
//   - drop a button under the video (e.g. the offer link right when the pitch starts), or take it away
//   - switch the YouTube stream (each night has its own live video id)
//   - a short line above the button (optional)
// GET  -> the current state (public). Netlify's CDN keeps one copy for 5 s, so thousands of viewers checking it
//         cost the function about one call per 5 s per CDN location, not one per viewer.
// POST -> change it. Needs the header x-live-key = the LIVE_CONTROL_KEY env var (set in Netlify, never in git).
//         No env var = switched off (503). Used by /live-control.
// Stored in Netlify Blobs, key "state": store "live" for production, "live-preview" for every preview, so testing
// on a preview never changes what real viewers see. Nothing about any person is stored.
import { getStore } from '@netlify/blobs';
import { timingSafeEqual, createHash } from 'node:crypto';

const EMPTY = { video: '', note: '', buy: { on: false, url: '', label: '' }, at: '' };
const YT = /^[A-Za-z0-9_-]{6,20}$/;

export function clean(input, prev) {
  const p = prev || EMPTY, d = input && typeof input === 'object' ? input : {};
  const str = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, n);
  const out = { video: p.video, note: p.note, buy: { ...p.buy }, at: new Date().toISOString() };
  if ('video' in d) { const v = str(d.video, 20); if (v && !YT.test(v)) return null; out.video = v; }
  if ('note' in d) out.note = str(d.note, 140);
  if (d.buy && typeof d.buy === 'object') {
    if ('url' in d.buy) {
      const u = str(d.buy.url, 500);
      if (u) { try { if (new URL(u).protocol !== 'https:') return null; } catch (e) { return null; } }
      out.buy.url = u;
    }
    if ('label' in d.buy) out.buy.label = str(d.buy.label, 40);
    if ('on' in d.buy) out.buy.on = d.buy.on === true;
  }
  if (out.buy.on && !out.buy.url) return null; // can't show a button that goes nowhere
  return out;
}

function same(a, b) {
  const h = x => createHash('sha256').update(String(x)).digest();
  return timingSafeEqual(h(a), h(b));
}

const json = (body, status, extra) => new Response(JSON.stringify(body), {
  status, headers: { 'Content-Type': 'application/json; charset=utf-8', ...(extra || {}) },
});

export default async (req, context) => {
  const prod = context && context.deploy && context.deploy.context === 'production';
  const store = getStore({ name: prod ? 'live' : 'live-preview', consistency: 'strong' });
  if (req.method === 'GET') {
    const s = (await store.get('state', { type: 'json' })) || EMPTY;
    return json({ ...s, room: prod ? 'real' : 'preview' }, 200, {
      'Cache-Control': 'public, max-age=0, must-revalidate',
      'Netlify-CDN-Cache-Control': 'public, s-maxage=5, stale-while-revalidate=10',
    });
  }
  if (req.method !== 'POST') return json({ ok: false }, 405);
  const key = process.env.LIVE_CONTROL_KEY;
  if (!key) return json({ ok: false, error: 'off' }, 503);
  if (!same(req.headers.get('x-live-key') || '', key)) return json({ ok: false, error: 'key' }, 401);
  let body; try { body = await req.json(); } catch (e) { return json({ ok: false, error: 'body' }, 400); }
  const prev = (await store.get('state', { type: 'json' })) || EMPTY;
  const next = clean(body, prev);
  if (!next) return json({ ok: false, error: 'bad' }, 400);
  await store.setJSON('state', next);
  return json({ ok: true, state: { ...next, room: prod ? 'real' : 'preview' } }, 200, { 'Cache-Control': 'no-store' });
};

export const config = { path: '/api/live' };
