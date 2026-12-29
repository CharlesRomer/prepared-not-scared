// Privacy (Dec 25): the hand-off fragment (#r= / #e=&n=) is removed from the address by head.js BEFORE the Meta pixel and
// PostHog load, kept in window.PNS_HANDOFF for funnel.js, and PostHog URL properties never carry a fragment.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const vm = require('vm');
const HEAD = fs.readFileSync(__dirname + '/../site/funnel/head.js', 'utf8');

function runHead(hash, search = '') {
  const calls = [];
  const location = { hash, search, pathname: '/confirmed', href: 'https://preparednotscared.org/confirmed' + search + hash };
  const window = {
    PNS_CONFIG: { posthogKey: '', metaPixelId: '' }, location,
    history: { state: { x: 1 }, replaceState: (st, t, url) => { calls.push([st, url]); location.hash = ''; location.href = 'https://preparednotscared.org' + url; } },
    localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
    document: { documentElement: { classList: { add() {} }, setAttribute() {} }, cookie: '', createElement: () => ({}), getElementsByTagName: () => [{ parentNode: { insertBefore() {} } }] },
    URLSearchParams, URL, atob: s => Buffer.from(s, 'base64').toString('binary'), JSON,
  };
  window.window = window;
  vm.runInNewContext(HEAD, Object.assign(window, { location, history: window.history, document: window.document, localStorage: window.localStorage, Math }));
  return { window, calls, location };
}

test('#r= hand-off: kept in window.PNS_HANDOFF, removed from the address (state preserved) before analytics', () => {
  const { window, calls, location } = runHead('#r=eyJlbWFpbCI6ImFAYi5jbyJ9', '?internal=1');
  assert.equal(window.PNS_HANDOFF, '#r=eyJlbWFpbCI6ImFAYi5jbyJ9');
  assert.deepEqual(calls, [[{ x: 1 }, '/confirmed?internal=1']]);
  assert.equal(location.hash, '');
});

test('#e=&n= (GHL emails) is removed too; plain anchors like #register stay', () => {
  assert.equal(runHead('#e=a%40b.co&n=Ann').calls.length, 1);
  const { window, calls } = runHead('#register');
  assert.equal(calls.length, 0);
  assert.equal(window.PNS_HANDOFF, '');
});

test('?mcp_token= (ManyChat) is removed from the address before analytics, other parameters kept, PNS_MCP set', () => {
  const { window, calls } = runHead('', '?mcp_token=abc.def-1&utm_campaign=x');
  assert.equal(JSON.stringify(window.PNS_MCP), '{"pid":""}');
  assert.deepEqual(calls, [[{ x: 1 }, '/confirmed?utm_campaign=x']]);
  const plain = runHead('', '?utm_source=meta');
  assert.equal(plain.window.PNS_MCP, false); assert.equal(plain.calls.length, 0);
  const only = runHead('#r=eyJ9', '?mcp_token=abc');
  assert.equal(only.calls.length, 2); assert.equal(only.window.PNS_HANDOFF, '#r=eyJ9');
  assert.equal(only.calls[1][1], '/confirmed');
});

// A real ManyChat token is base64url(JSON {pid, sid, ax, ts, exp}) '.' signature (checked against stored URLs, Dec 29).
function mcpToken(payload) { return Buffer.from(JSON.stringify(payload)).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') + '.sig_x9Y8z7'; }

test('ManyChat token: only the page id is kept (PNS_MCP.pid); the subscriber part is never stored anywhere on window', () => {
  const tok = mcpToken({ pid: 5087728, sid: 1234567890, ax: 'abcdefabcdef', ts: 1767000000, exp: 1767100000 });
  const { window, calls } = runHead('', '?mcp_token=' + tok + '&x=1');
  assert.equal(JSON.stringify(window.PNS_MCP), '{"pid":"5087728"}');
  assert.deepEqual(calls, [[{ x: 1 }, '/confirmed?x=1']]);
  const kept = JSON.stringify(Object.keys(window).filter(k => /^PNS_/.test(k)).map(k => window[k]));
  assert.ok(!kept.includes('1234567890') && !kept.includes('sig_x9Y8z7'), 'subscriber id / signature not kept: ' + kept);
  assert.ok(!JSON.stringify(window.PNS_MCP).includes('abcdef'));
  const other = runHead('', '?mcp_token=' + mcpToken({ pid: 999, sid: 1 }));
  assert.equal(other.window.PNS_MCP.pid, '999');
  const bad = runHead('', '?mcp_token=not-a-token');
  assert.equal(JSON.stringify(bad.window.PNS_MCP), '{"pid":""}', 'unreadable token: still a ManyChat visit, page unknown');
  assert.equal(bad.calls.length, 1, 'still stripped');
});

test('funnel.js: ManyChat page 5087728 -> campaign pns27_organic_stella; other pages leave the campaign empty', () => {
  const F = fs.readFileSync(__dirname + '/../site/funnel/funnel.js', 'utf8');
  assert.match(F, /var MCP_PAGES = \{ '5087728': 'pns27_organic_stella' \};/);
  assert.match(F, /if \(window\.PNS_MCP && !fromUrl\.utm_source\) \{\s*fromUrl\.utm_source = 'manychat'; fromUrl\.utm_medium = fromUrl\.utm_medium \|\| 'dm';/);
  assert.match(F, /if \(mcpCampaign && !fromUrl\.utm_campaign\) fromUrl\.utm_campaign = mcpCampaign;/);
});

test('pnsSanitize removes mcp_token from PostHog URL properties too', () => {
  const { window } = runHead('');
  const out = window.pnsSanitize({ $current_url: 'https://preparednotscared.org/?mcp_token=abc&utm_source=x', $referrer: 'https://x.y/?a=1&mcp_token=zz', $set_once: { $initial_current_url: 'https://preparednotscared.org/?mcp_token=abc' } });
  assert.equal(out.$current_url, 'https://preparednotscared.org/?utm_source=x');
  assert.equal(out.$referrer, 'https://x.y/?a=1');
  assert.equal(out.$set_once.$initial_current_url, 'https://preparednotscared.org/');
});

test('pnsSanitize strips everything after # from PostHog URL properties, including $set_once', () => {
  const { window } = runHead('');
  const p = window.pnsSanitize({ $current_url: 'https://x.org/vip#r=abc', $referrer: 'https://x.org/#e=a@b.co', other: 'keep#this',
    $set_once: { $initial_current_url: 'https://x.org/confirmed#r=zzz', $initial_referrer: '$direct' } });
  assert.equal(p.$current_url, 'https://x.org/vip'); assert.equal(p.$referrer, 'https://x.org/');
  assert.equal(p.other, 'keep#this'); assert.equal(p.$set_once.$initial_current_url, 'https://x.org/confirmed');
  assert.equal(p.$set_once.$initial_referrer, '$direct');
  assert.equal(window.pnsSanitize(null), null);
});

test('head.js wires sanitize_properties + before_send into posthog.init', () => {
  assert.match(HEAD, /sanitize_properties: function \(props\) \{ return window\.pnsSanitize\(props\); \}/);
  assert.match(HEAD, /before_send: function \(ev\)/);
  // the strip runs before the pixel and PostHog blocks
  assert.ok(HEAD.indexOf('window.PNS_HANDOFF = HANDOFF') < HEAD.indexOf("fbevents.js"));
  assert.ok(HEAD.indexOf('window.PNS_HANDOFF = HANDOFF') < HEAD.indexOf('posthog.init'));
});

test('funnel.js reads the hand-off from window.PNS_HANDOFF, not location.hash', () => {
  const F = fs.readFileSync(__dirname + '/../site/funnel/funnel.js', 'utf8');
  assert.match(F, /var HASH = typeof window\.PNS_HANDOFF === 'string' \? window\.PNS_HANDOFF : \(location\.hash \|\| ''\);/);
  const code = F.split('\n').filter(l => !/^\s*\/\//.test(l)).join('\n');
  assert.equal((code.match(/location\.hash/g) || []).length, 2, 'only the fallback + the leftover-strip check use location.hash');
});
