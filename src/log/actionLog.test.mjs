import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ACTION_ENDPOINT, BATCH_BYTES, BATCH_EVENTS, BUCKET_EVENTS, FLUSH_DELAY_MS, QUEUE_MAX,
  beginAction, createActionLog, installActionLog, recordAction, uninstallActionLog,
} from './actionLog.js';

function harness(overrides = {}) {
  const posts = [];
  const timers = new Map();
  let id = 0;
  let clock = 1_000_000;
  const log = createActionLog({
    fetchImpl: async (url, init) => { posts.push({ url, init, body: JSON.parse(init.body) }); return { ok: true, status: 202 }; },
    now: () => clock,
    tab: 'abC123',
    setTimer: (fn, ms) => { timers.set(++id, { fn, ms }); return id; },
    clearTimer: (i) => timers.delete(i),
    ...overrides,
  });
  return { log, posts, timers, advance: (ms) => { clock += ms; } };
}

const layer = (log, n) => log.recordAction('layer', 'on', { args: { layerId: `l${n}` }, origin: 'user' });
const FEATURES = ['layer', 'style', 'mapstack', 'camera', 'track', 'select', 'share', 'scene', 'cctv', 'ui'];

test('identical events are never merged', async () => {
  const { log, posts } = harness();
  for (let i = 0; i < 3; i += 1) log.recordAction('layer', 'on', { args: { layerId: 'flights' }, origin: 'user' });
  await log.flush();
  assert.equal(posts[0].body.events.length, 3);
  assert.equal(new Set(posts[0].body.events.map((e) => e.id)).size, 3);
  assert.equal(posts[0].url, ACTION_ENDPOINT);
  assert.equal(posts[0].init.keepalive, true);
});

test('events are sanitized and carry the tab id', async () => {
  const { log, posts } = harness();
  log.recordAction('layer', 'on', { args: { layerId: 'flights', secret: 'x' }, origin: 'user', ms: 3 });
  await log.flush();
  const [event] = posts[0].body.events;
  assert.deepEqual([event.feature, event.action, event.tab, event.args], ['layer', 'on', 'abC123', { layerId: 'flights' }]);
});

test('a batch holds at most 50 events and the rest goes in the next batch', async () => {
  const { log, posts } = harness();
  for (let i = 0; i < 120; i += 1) log.recordAction(FEATURES[i % FEATURES.length], 'x_y');
  // 10 features x 30 tokens: all 120 fit the buckets.
  assert.equal(log.pending(), 120);
  await log.flush();
  assert.equal(posts.length, 3);
  assert.deepEqual(posts.map((p) => p.body.events.length), [BATCH_EVENTS, BATCH_EVENTS, 20]);
});

test('a batch body stays under 32 KB', async () => {
  const { log, posts } = harness();
  const features = [['voice', 'fly_to_location'], ['nav', 'search'], ['cctv', 'select'], ['track', 'start'], ['select', 'entity']];
  for (let i = 0; i < 40; i += 1) {
    const [f, a] = features[i % features.length];
    log.recordAction(f, a, { args: { query: 'q'.repeat(300), cameraId: 'c'.repeat(300), layerId: 'x'.repeat(300) }, error: 'e'.repeat(1000) });
  }
  await log.flush();
  assert.ok(posts.length >= 1);
  for (const post of posts) assert.ok(post.init.body.length <= 32 * 1024);
  assert.ok(BATCH_BYTES < 32 * 1024);
});

test('queue overflow drops the oldest and reports system.actions_dropped', async () => {
  const { log, posts } = harness();
  for (let i = 0; i < QUEUE_MAX + 7; i += 1) log.recordAction(FEATURES[i % FEATURES.length], 'x_y');
  assert.equal(log.pending(), QUEUE_MAX);
  await log.flush();
  const first = posts[0].body.events[0];
  assert.equal(first.feature, 'system');
  assert.equal(first.action, 'actions_dropped');
  assert.equal(first.args.count, 7);
});

test('token bucket: 30 events per feature, overflow becomes a dropped count', async () => {
  const { log, posts, advance } = harness();
  for (let i = 0; i < BUCKET_EVENTS + 6; i += 1) layer(log, i);
  assert.equal(log.pending(), BUCKET_EVENTS);
  await log.flush();
  const dropped = posts.flatMap((p) => p.body.events).find((e) => e.action === 'actions_dropped');
  assert.equal(dropped.args.count, 6);
  advance(10_000);
  layer(log, 100);
  assert.equal(log.pending(), 1, 'the bucket refills with time');
});

test('the bucket is per feature', () => {
  const { log } = harness();
  for (let i = 0; i < 40; i += 1) layer(log, i);
  log.recordAction('style', 'change', { args: { style: 'noir' } });
  assert.equal(log.pending(), BUCKET_EVENTS + 1);
});

test('ageMs is the time since the event, clamped to 5 minutes', async () => {
  const { log, posts, advance } = harness();
  layer(log, 1);
  advance(1500);
  await log.flush();
  assert.equal(posts[0].body.events[0].ageMs, 1500);
  layer(log, 2);
  advance(10 * 60_000);
  await log.flush();
  assert.equal(posts[1].body.events[0].ageMs, 300_000);
});

test('a flush is scheduled after the first event and runs from the timer', async () => {
  const { log, posts, timers } = harness();
  layer(log, 1);
  layer(log, 2);
  assert.equal(timers.size, 1);
  const [timer] = timers.values();
  assert.equal(timer.ms, FLUSH_DELAY_MS);
  timer.fn();
  await Promise.resolve();
  assert.equal(posts.length, 1);
});

test('flushes on visibilitychange to hidden and on pagehide', () => {
  uninstallActionLog();
  const posts = [];
  const doc = Object.assign(new EventTarget(), { visibilityState: 'visible' });
  const win = new EventTarget();
  installActionLog({ doc, win, fetchImpl: async (u, init) => { posts.push(init); return { ok: true }; }, tab: 'abC123', setTimer: () => 1 });
  recordAction('layer', 'on', { args: { layerId: 'flights' } });
  doc.dispatchEvent(new Event('visibilitychange'));
  assert.equal(posts.length, 0, 'visible does not flush');
  doc.visibilityState = 'hidden';
  doc.dispatchEvent(new Event('visibilitychange'));
  assert.equal(posts.length, 1);
  assert.equal(posts[0].keepalive, true);
  recordAction('layer', 'off', { args: { layerId: 'flights' } });
  win.dispatchEvent(new Event('pagehide'));
  assert.equal(posts.length, 2);
  assert.equal(posts[1].keepalive, true);
  uninstallActionLog();
});

test('does nothing before install and never throws', () => {
  uninstallActionLog();
  assert.equal(recordAction('layer', 'on', {}), '');
  const handle = beginAction('nav', 'search', { query: 'x' });
  assert.equal(handle.end({}), '');
});

test('never throws when fetch rejects, throws or is absent; warns once', async () => {
  const warnings = [];
  const original = console.warn;
  console.warn = (m) => warnings.push(m);
  try {
    const rejecting = harness({ fetchImpl: async () => { throw new Error('offline'); } });
    layer(rejecting.log, 1);
    assert.equal(await rejecting.log.flush(), false);
    layer(rejecting.log, 2);
    assert.equal(await rejecting.log.flush(), false);
    assert.equal(warnings.filter((m) => m.startsWith('[action-log]')).length, 1);
    const throwing = harness({ fetchImpl: () => { throw new Error('sync'); } });
    layer(throwing.log, 1);
    assert.equal(await throwing.log.flush(), false);
    const saved = globalThis.fetch;
    delete globalThis.fetch;
    try {
      const absent = createActionLog({ tab: 'abC123', setTimer: () => 1, clearTimer: () => {} });
      layer(absent, 1);
      assert.equal(await absent.flush(), false);
    } finally { globalThis.fetch = saved; }
  } finally { console.warn = original; }
});

test('the tab id is a random 6-character id, stable for one log', () => {
  const a = createActionLog({ setTimer: () => 1 });
  const b = createActionLog({ setTimer: () => 1 });
  assert.match(a.tab, /^[0-9A-Za-z]{6}$/);
  assert.equal(a.tab, a.tab);
  assert.notEqual(a.tab, b.tab);
});

test('beginAction records ms once; ids are letters so digit masking keeps them', async () => {
  const { log, posts, advance } = harness();
  const act = log.beginAction('nav', 'search', { query: 'Jl. Pemuda 31' }, { origin: 'user' });
  advance(250);
  act.end({ label: 'Pemuda' });
  act.fail(new Error('late'));
  await log.flush();
  assert.equal(posts[0].body.events.length, 1);
  const [event] = posts[0].body.events;
  assert.deepEqual([event.id, event.ms, event.outcome, event.args.query], [act.id, 250, 'ok', 'Jl. Pemuda 31']);
  assert.match(act.id, /^[a-z]+$/);
  assert.equal(log.lastNavigationActionId(), act.id);
});

test('beginAction with awaitPose attaches the settled pose after the camera stops', async () => {
  const listeners = { start: [], end: [] };
  const evt = (key) => ({ addEventListener: (fn) => { listeners[key].push(fn); return () => {}; } });
  const camera = {
    moveStart: evt('start'), moveEnd: evt('end'),
    positionCartographic: { latitude: 0.1, longitude: 0.2, height: 1000 }, positionWC: { x: 0, y: 0, z: 1 },
    upWC: { x: 0, y: 0, z: 1 }, heading: 0, pitch: -0.5, roll: 0,
  };
  const { log, posts } = harness();
  log.attachViewer({ camera, scene: {} });
  const act = log.beginAction('nav', 'city', { locationId: 'tokyo' }, { origin: 'user', awaitPose: true });
  listeners.start.forEach((fn) => fn());
  act.end({});
  assert.equal(log.pending(), 0, 'waits for the camera');
  listeners.end.forEach((fn) => fn());
  await Promise.resolve();
  await log.flush();
  const [event] = posts[0].body.events;
  assert.equal(event.pose.settled, true);
  assert.equal(event.pose.upDot, 1);
});

test('an action recorded without an origin reads as user, or as voice while a voice tool runs', async () => {
  const { log, posts, advance } = harness();
  log.recordAction('ui', 'globe_reset');
  const voice = log.beginAction('voice', 'zoom_to_globe', {}, { origin: 'voice' });
  log.recordAction('ui', 'globe_reset');
  voice.end({});
  advance(1000);
  assert.equal(log.recentActionId('voice'), voice.id, 'grace period after the tool ended');
  advance(1000);
  assert.equal(log.recentActionId('voice'), null);
  log.recordAction('ui', 'globe_reset');
  await log.flush();
  const resets = posts[0].body.events.filter((e) => e.action === 'globe_reset');
  assert.deepEqual(resets.map((e) => [e.origin, e.cause]), [['user', undefined], ['voice', voice.id], ['user', undefined]]);
});

test('after a 401 or 403 the log stops posting, drops its queue and warns once', async () => {
  for (const status of [401, 403]) {
    const warnings = [];
    const original = console.warn;
    console.warn = (...args) => warnings.push(args.join(' '));
    try {
      let calls = 0;
      const { log } = harness({ fetchImpl: async () => { calls += 1; return { ok: false, status }; } });
      layer(log, 1);
      layer(log, 2);
      assert.equal(await log.flush(), false);
      assert.equal(calls, 1);
      layer(log, 3);
      assert.equal(log.pending(), 0, 'later events are not queued');
      await log.flush();
      assert.equal(calls, 1, 'no second request');
      assert.equal(warnings.length, 1);
      assert.match(warnings[0], new RegExp(`HTTP ${status}`));
    } finally {
      console.warn = original;
    }
  }
});

test('other failures (500) keep retrying and do not pause the log', async () => {
  let calls = 0;
  const { log } = harness({ fetchImpl: async () => { calls += 1; return { ok: false, status: 500 }; } });
  layer(log, 1);
  await log.flush();
  layer(log, 2);
  await log.flush();
  assert.equal(calls, 2);
});
