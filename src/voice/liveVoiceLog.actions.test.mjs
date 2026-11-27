import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createLiveVoiceLog, toolResultEvent } from './liveVoiceLog.js';
import { createActionLog } from '../log/actionLog.js';

// Action Log side of liveVoiceLog: one record per tool call (ok / fail / cancelled).

function cameraHarness() {
  const listeners = { start: [], end: [] };
  const evt = (k) => ({ addEventListener: (fn) => { listeners[k].push(fn); return () => {}; } });
  const camera = {
    moveStart: evt('start'), moveEnd: evt('end'), positionCartographic: { latitude: 0.1, longitude: 0.2, height: 900 },
    positionWC: { x: 0, y: 0, z: 1 }, upWC: { x: 0, y: 0, z: 1 }, heading: 0, pitch: -0.7, roll: 0,
  };
  return { camera, fire: (k) => listeners[k].forEach((fn) => fn()) };
}

function harness({ log = () => {}, viewer } = {}) {
  const events = [];
  let clock = 5000;
  const actions = createActionLog({
    fetchImpl: async (u, init) => { events.push(...JSON.parse(init.body).events); return { ok: true }; },
    now: () => clock, tab: 'abC123', setTimer: () => 1, clearTimer: () => {},
  });
  if (viewer) actions.attachViewer(viewer);
  const vl = createLiveVoiceLog({ log, beginAction: actions.beginAction, setTimer: () => 1, clearTimer: () => {} });
  return {
    vl, actions, events, tick: (ms) => { clock += ms; },
    sent: async () => { await actions.flush(); return events; },
  };
}

test('wrapRunner records ok, fail and cancelled tool calls, each with ms', async () => {
  const { vl, sent, tick } = harness();
  const results = {
    set_visual_style: { ok: true, style: 'noir' },
    set_layer_visibility: { ok: false, error: 'Layer failed' },
    set_hud: { ok: false, cancelled: true, error: 'Request was superseded by a newer voice turn' },
  };
  const run = vl.wrapRunner(async (name) => { tick(40); return results[name]; });
  await run('set_visual_style', { style: 'noir' });
  await run('set_layer_visibility', { layerId: 'flights', enabled: true });
  await run('set_hud', { visible: 'on' });
  const events = await sent();
  assert.deepEqual(events.map((e) => [e.action, e.outcome, e.ms, e.origin]), [
    ['set_visual_style', 'ok', 40, 'voice'],
    ['set_layer_visibility', 'fail', 40, 'voice'],
    ['set_hud', 'cancelled', 40, 'voice'],
  ]);
  assert.equal(events[0].args.style, 'noir');
  assert.equal(events[1].error, 'Layer failed');
});

test('wrapRunner records a thrown tool as fail and rethrows the original error', async () => {
  const { vl, sent } = harness();
  const boom = new Error('runner exploded');
  await assert.rejects(vl.wrapRunner(async () => { throw boom; })('zoom_to_globe', {}), (e) => e === boom);
  const [event] = await sent();
  assert.deepEqual([event.action, event.outcome, event.error, typeof event.ms], ['zoom_to_globe', 'fail', 'runner exploded', 'number']);
});

test('fly_to_location waits for the settled pose; set_hud does not', async () => {
  const { camera, fire } = cameraHarness();
  const { vl, actions, sent } = harness({ viewer: { camera, scene: {} } });
  const run = vl.wrapRunner(async () => ({ ok: true, label: 'Surabaya' }));
  await run('set_hud', { visible: 'on' });
  const pending = run('fly_to_location', { query: 'Surabaya' });
  fire('start');
  await pending;
  assert.equal(actions.pending(), 1, 'set_hud is recorded, the flight still waits for moveEnd');
  fire('end');
  await Promise.resolve();
  const events = await sent();
  const fly = events.find((e) => e.action === 'fly_to_location');
  assert.equal(fly.pose.settled, true);
  assert.equal(fly.pose.lat, 5.72958);
  assert.equal(fly.result.label, 'Surabaya');
  assert.equal(fly.args.query, 'Surabaya');
  assert.equal(events.find((e) => e.action === 'set_hud').pose, undefined);
});

test('the Server Log tool row names its Action Log id', async () => {
  const logged = [];
  const { vl } = harness({ log: (e) => logged.push(e) });
  const failure = { ok: false, error: 'Geocoder unavailable' };
  await vl.wrapRunner(async () => failure)('set_hud', {});
  vl.observer.onToolResult('set_hud', failure);
  assert.match(logged[0].detail.actionId, /^[a-z]+$/);
  assert.equal(toolResultEvent('set_hud', failure).detail.actionId, undefined);
});

test('no transcript or prompt text ever reaches the queued payload', async () => {
  const { vl, sent } = harness();
  const secret = 'SECRET_TEST_123';
  const run = vl.wrapRunner(async () => ({ ok: true, transcript: secret, answer: secret, prompt: secret }));
  await run('read_screen', { question: secret });
  await run('analyst_query', { query: secret, question: secret, limit: 5 });
  await run('set_hud', { visible: 'on', prompt: secret, transcript: secret, instructions: secret });
  await run('annotate_map', { label: secret, title: secret, persist: true });
  const events = await sent();
  assert.equal(events.length, 4);
  const wire = JSON.stringify(events);
  assert.equal(wire.includes(secret), false);
  assert.equal(/transcript|question|prompt|instructions/.test(wire), false);
});
