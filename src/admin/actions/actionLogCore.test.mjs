import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MAX_AGE_MS, normalizeActionEvent, pruneActions, queryActions } from './actionLogCore.mjs';

const NOW = Date.UTC(2026, 10, 27, 12);
const ctx = { actor: 'user-1', role: 'admin', nowMs: NOW, id: 'srv-1' };

test('normalizes a known event: short action name, record fields, allowlisted args only', () => {
  const r = normalizeActionEvent({
    feature: 'layer', action: 'layer.on', outcome: 'ok', origin: 'voice', ms: 12.4, tab: 'aB3dE9',
    args: { layerId: 'aircraft', password: 'nope', extra: 1 }, id: 'c-1', cause: 'p-1',
  }, { ...ctx, client: { version: '0.1.1', browser: 'Chrome 141', other: 'x' } });
  assert.equal(r.feature, 'layer');
  assert.equal(r.action, 'on');
  assert.equal(r.origin, 'voice');
  assert.equal(r.ms, 12);
  assert.equal(r.tab, 'aB3dE9');
  assert.equal(r.id, 'c-1');
  assert.equal(r.cause, 'p-1');
  assert.equal(r.at, NOW);
  assert.deepEqual(r.client, { version: '0.1.1', browser: 'Chrome 141' });
  assert.equal('password' in r.args, false);
  assert.equal('extra' in r.args, false);
});

test('an actor or role the client sends is ignored; the context wins; no actor stays null', () => {
  const r = normalizeActionEvent({ feature: 'ui', action: 'globe_reset', outcome: 'ok', actor: 'forged', role: 'super_admin' }, ctx);
  assert.deepEqual([r.actor, r.role], ['user-1', 'admin']);
  const anon = normalizeActionEvent({ feature: 'ui', action: 'globe_reset', outcome: 'ok' }, { nowMs: NOW });
  assert.deepEqual([anon.actor, anon.role], [null, null]);
});

test('a tab id is kept only when it is 6 base62 characters, and is never invented', () => {
  const base = { feature: 'ui', action: 'globe_reset', outcome: 'ok' };
  assert.equal(normalizeActionEvent({ ...base, tab: 'abc123' }, ctx).tab, 'abc123');
  for (const tab of ['short', 'toolong1', 'ab-123', 12345]) assert.equal('tab' in normalizeActionEvent({ ...base, tab }, ctx), false);
  assert.equal('tab' in normalizeActionEvent(base, ctx), false);
});

test('ageMs backdates `at` and is clamped to 0..5 minutes', () => {
  const base = { feature: 'ui', action: 'globe_reset', outcome: 'ok' };
  assert.equal(normalizeActionEvent({ ...base, ageMs: 2000 }, ctx).at, NOW - 2000);
  const huge = normalizeActionEvent({ ...base, ageMs: 9e9 }, ctx);
  assert.deepEqual([huge.at, huge.ageMs], [NOW - MAX_AGE_MS, MAX_AGE_MS]);
  assert.equal(normalizeActionEvent({ ...base, ageMs: -50 }, ctx).at, NOW);
  assert.equal(normalizeActionEvent({ ...base, ageMs: 'x' }, ctx).at, NOW);
});

test('invalid input is rejected; an unknown action keeps empty args; a bad origin becomes system', () => {
  for (const bad of [null, [], 'x', { feature: 'nope', action: 'a', outcome: 'ok' }, { feature: 'ui', action: 'Bad Name', outcome: 'ok' }, { feature: 'ui', action: 'x', outcome: 'maybe' }]) {
    assert.equal(normalizeActionEvent(bad, ctx), null);
  }
  const r = normalizeActionEvent({ feature: 'ui', action: 'brand_new', outcome: 'ok', origin: 'martian', args: { a: 1 }, result: { b: 2 } }, ctx);
  assert.deepEqual([r.args, r.result, r.origin], [{}, {}, 'system']);
});

const rec = (over) => ({ id: String(Math.random()), at: NOW, actor: 'u1', feature: 'layer', action: 'on', origin: 'user', outcome: 'ok', args: {}, result: {}, ...over });

test('queryActions filters, searches, returns newest first and pages', () => {
  const records = [
    rec({ id: 'a', at: NOW - 5000, feature: 'nav', action: 'fly_to', args: { query: 'Surabaya' } }),
    rec({ id: 'b', at: NOW - 4000, actor: 'u2', outcome: 'fail', error: 'timeout' }),
    rec({ id: 'c', at: NOW - 3000, origin: 'voice', tab: 'abc123' }),
    rec({ id: 'd', at: NOW - 2000 }),
  ];
  const ids = (f) => queryActions(records, f).entries.map((e) => e.id);
  assert.deepEqual(ids({}), ['d', 'c', 'b', 'a']);
  assert.deepEqual(ids({ feature: 'nav' }), ['a']);
  assert.deepEqual(ids({ action: 'nav.fly_to' }), ['a']);
  assert.deepEqual(ids({ action: 'on' }), ['d', 'c', 'b']);
  assert.deepEqual(ids({ actor: 'u2' }), ['b']);
  assert.deepEqual(ids({ outcome: 'fail' }), ['b']);
  assert.deepEqual(ids({ origin: 'voice' }), ['c']);
  assert.deepEqual(ids({ tab: 'abc123' }), ['c']);
  assert.deepEqual(ids({ from: NOW - 3500, to: NOW - 2500 }), ['c']);
  assert.deepEqual(ids({ q: 'surabaya' }), ['a']);
  assert.deepEqual(ids({ q: 'TIMEOUT' }), ['b']);
  const page = queryActions(records, { limit: 3, offset: 1 });
  assert.deepEqual([page.entries.map((e) => e.id), page.total, page.nextOffset], [['c', 'b', 'a'], 4, null]);
  assert.equal(queryActions(records, { limit: 2 }).nextOffset, 2);
  assert.deepEqual([page.offset, page.limit], [1, 3]);
});

test('q also matches the record id and the cause id, case-insensitively', () => {
  const records = [rec({ id: 'Parent-1' }), rec({ id: 'child-2', cause: 'Parent-1' }), rec({ id: 'other-3' })];
  assert.deepEqual(queryActions(records, { q: 'parent-1' }).entries.map((e) => e.id), ['child-2', 'Parent-1']);
  assert.deepEqual(queryActions(records, { q: 'CHILD-2' }).entries.map((e) => e.id), ['child-2']);
});

test('pruneActions drops records older than the retention window', () => {
  const day = 86_400_000;
  const kept = pruneActions([rec({ id: 'old', at: NOW - 15 * day }), rec({ id: 'edge', at: NOW - 13 * day }), rec({ id: 'new' })], NOW);
  assert.deepEqual(kept.map((r) => r.id), ['edge', 'new']);
  assert.equal(pruneActions([rec({ at: NOW - 2 * day })], NOW, 1).length, 0);
});
