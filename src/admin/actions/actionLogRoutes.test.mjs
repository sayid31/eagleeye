import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createActionBudgets, installActionLogRoutes, parseActionQuery } from './actionLogRoutes.mjs';
import { createActionLog } from './actionLogStore.mjs';

const ORIGIN = 'http://localhost:4173';
const JSON_HEADERS = { host: 'localhost:4173', origin: ORIGIN, 'content-type': 'application/json' };
const ACTOR = { user: { id: 'user-7' }, role: 'user' };
const SUPER = { user: { id: 'user-root' }, role: 'super_admin' };
const EV = { feature: 'ui', action: 'globe_reset', outcome: 'ok' };

function setup({ budgets } = {}) {
  const log = createActionLog({ persist: false });
  const routes = new Map();
  installActionLogRoutes({ use: (p, h) => routes.set(p, h) }, { log, readRequestBody: async (req) => req.body ?? '', ...(budgets ? { budgets } : {}) });
  const call = (route, { method = 'GET', url = '/', body, headers = JSON_HEADERS, actor } = {}) => new Promise((resolve) => {
    const out = {};
    const res = { set statusCode(v) { out.status = v; }, setHeader() {}, end: (text) => { out.json = JSON.parse(text); resolve(out); } };
    const req = { method, url, headers, gevActor: actor, body: body === undefined ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)) };
    routes.get(route)(req, res);
  });
  return { call, log, routes };
}

test('both routes are registered', () => {
  const { routes } = setup();
  assert.deepEqual([...routes.keys()].sort(), ['/api/actions', '/api/admin/actions']);
});

test('POST refuses cross-origin and non-JSON (403), bad bodies (400), other methods (405), and no actor (401)', async () => {
  const { call, log } = setup();
  const body = { events: [EV] };
  assert.equal((await call('/api/actions', { method: 'POST', body, actor: ACTOR, headers: { ...JSON_HEADERS, origin: 'http://evil.example.com' } })).status, 403);
  assert.equal((await call('/api/actions', { method: 'POST', body, actor: ACTOR, headers: { ...JSON_HEADERS, 'content-type': 'text/plain' } })).status, 403);
  assert.equal((await call('/api/actions', { method: 'POST', body: '{nope', actor: ACTOR })).status, 400);
  assert.equal((await call('/api/actions', { method: 'POST', body: { events: 'x' }, actor: ACTOR })).status, 400);
  assert.equal((await call('/api/actions', { method: 'GET', actor: ACTOR })).status, 405);
  assert.equal((await call('/api/actions', { method: 'POST', body })).status, 401);
  assert.equal(log.size(), 0);
});

test('POST stamps the actor and role from req.gevActor and ignores what the client sends', async () => {
  const { call, log } = setup();
  const r = await call('/api/actions', { method: 'POST', actor: ACTOR, body: {
    client: { version: '0.1.1', browser: 'Chrome 141' },
    events: [{ ...EV, actor: 'forged', role: 'super_admin' }, { feature: 'bogus', action: 'x', outcome: 'ok' }],
  } });
  assert.deepEqual([r.status, r.json], [200, { accepted: 1, dropped: 1 }]);
  const [entry] = log.query({}).entries;
  assert.deepEqual([entry.actor, entry.role, entry.client], ['user-7', 'user', { version: '0.1.1', browser: 'Chrome 141' }]);
});

test('POST truncates above 50 events and counts the rest as dropped', async () => {
  const { call, log } = setup();
  const r = await call('/api/actions', { method: 'POST', actor: ACTOR, body: { events: Array.from({ length: 60 }, () => EV) } });
  assert.deepEqual([r.status, r.json], [200, { accepted: 50, dropped: 10 }]);
  assert.equal(log.size(), 50);
});

test('POST answers 429 with accepted/dropped when the per-actor budget is spent, others are unaffected', async () => {
  const { call } = setup({ budgets: createActionBudgets({ perActor: 2 }) });
  const body = { events: [EV, EV, EV] };
  const first = await call('/api/actions', { method: 'POST', actor: ACTOR, body });
  assert.deepEqual([first.status, first.json], [429, { accepted: 2, dropped: 1 }]);
  assert.equal((await call('/api/actions', { method: 'POST', actor: ACTOR, body: { events: [EV] } })).status, 429);
  assert.equal((await call('/api/actions', { method: 'POST', actor: SUPER, body: { events: [EV] } })).status, 200);
});

test('the global budget caps all actors together', () => {
  const budgets = createActionBudgets({ perActor: 10, global: 3 });
  assert.equal(budgets.take('a', 2), 2);
  assert.equal(budgets.take('b', 2), 1);
  assert.equal(budgets.take('c', 2), 0);
});

test('budgets reset each minute', () => {
  let t = 0;
  const budgets = createActionBudgets({ perActor: 1, now: () => t });
  assert.equal(budgets.take('a', 1), 1);
  assert.equal(budgets.take('a', 1), 0);
  t = 60_000;
  assert.equal(budgets.take('a', 1), 1);
});

test('GET: refused for a missing or non-super actor, and filters for a super admin', async () => {
  const { call, log } = setup();
  log.record(EV, { actor: 'u1' });
  log.record({ feature: 'layer', action: 'on', outcome: 'fail', origin: 'voice' }, { actor: 'u2' });
  assert.equal((await call('/api/admin/actions')).status, 401);
  assert.equal((await call('/api/admin/actions', { actor: ACTOR })).status, 403);
  assert.equal((await call('/api/admin/actions', { actor: { user: { id: 'a' }, role: 'admin' } })).status, 403);
  const all = await call('/api/admin/actions', { actor: SUPER });
  assert.equal(all.json.total, 2);
  assert.ok(all.json.features.includes('voice'));
  assert.deepEqual((await call('/api/admin/actions', { actor: SUPER, url: '/?outcome=fail&origin=voice' })).json.entries.map((e) => e.actor), ['u2']);
  assert.deepEqual((await call('/api/admin/actions', { actor: SUPER, url: '/?actor=u1&feature=ui' })).json.entries.map((e) => e.actor), ['u1']);
  assert.equal((await call('/api/admin/actions', { actor: SUPER, method: 'POST' })).status, 405);
});

test('GET supports tab, epoch-ms from/to, and q on id/cause; the reply carries offset and limit', async () => {
  let t = 1_000_000;
  const log = createActionLog({ persist: false, now: () => (t += 1000) });
  const routes = new Map();
  installActionLogRoutes({ use: (p, h) => routes.set(p, h) }, { log, readRequestBody: async () => '' });
  const get = (url) => new Promise((resolve) => {
    const res = { setHeader() {}, end: (text) => resolve(JSON.parse(text)) };
    routes.get('/api/admin/actions')({ method: 'GET', url, headers: {}, gevActor: SUPER }, res);
  });
  log.record({ ...EV, id: 'parent-A', tab: 'aaaaaa' });   // at 1_001_000
  log.record({ ...EV, id: 'child-B', cause: 'parent-A', tab: 'bbbbbb' }); // at 1_002_000
  log.record({ ...EV, id: 'solo-C', tab: 'bbbbbb' });      // at 1_003_000
  assert.deepEqual((await get('/?tab=bbbbbb')).entries.map((e) => e.id), ['solo-C', 'child-B']);
  assert.equal((await get('/?tab=bad')).total, 3, 'a malformed tab is ignored');
  assert.deepEqual((await get('/?from=1002000&to=1002500')).entries.map((e) => e.id), ['child-B']);
  assert.deepEqual((await get(`/?from=${new Date(1_002_500).toISOString()}`)).entries.map((e) => e.id), ['solo-C']);
  assert.deepEqual((await get('/?q=PARENT-a')).entries.map((e) => e.id), ['child-B', 'parent-A']);
  const page = await get('/?limit=1&offset=1');
  assert.deepEqual([page.total, page.offset, page.limit, page.entries.length], [3, 1, 1, 1]);
});

test('parseActionQuery keeps only known values and clamps paging', () => {
  const q = parseActionQuery('/?feature=nav&action=nav.fly_to&actor=u1&outcome=fail&origin=voice&tab=abc123&from=1000&to=2026-11-27&q=fly&limit=500&offset=20');
  assert.deepEqual(q, { feature: 'nav', action: 'nav.fly_to', actor: 'u1', outcome: 'fail', origin: 'voice', tab: 'abc123', from: 1000, to: Date.parse('2026-11-27'), q: 'fly', limit: 200, offset: 20 });
  assert.deepEqual(parseActionQuery('/?feature=x&outcome=y&origin=z&tab=no&action=Bad!&limit=-1&from=junk'), {
    feature: undefined, action: undefined, actor: undefined, outcome: undefined, origin: undefined, tab: undefined,
    from: undefined, to: undefined, q: '', limit: 100, offset: 0,
  });
});
