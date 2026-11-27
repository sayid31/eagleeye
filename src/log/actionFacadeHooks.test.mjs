import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installFacadeHooks, wrapMethod } from './actionFacadeHooks.js';

function setup({ voice = null } = {}) {
  const records = [];
  const actions = {
    recordAction: (feature, action, options = {}) => { records.push({ feature, action, ...options }); },
    recentActionId: (feature) => (feature === 'voice' ? voice : null),
  };
  const calls = [];
  const styleManager = {
    marker: 'ui',
    setCameraAngle(mode) { calls.push(['angle', this.marker, mode]); return { ok: true }; },
    setHudVisible(mode) { return mode === 'bad' ? { ok: false, error: 'Unknown' } : { ok: true, visible: mode === 'on' }; },
    setDetection() { return { ok: true }; },
    toggleCleanView() { return undefined; },
    setOrbit(enabled) { return { ok: true, orbiting: enabled }; },
    hud: { visible: false, toggle() { this.visible = !this.visible; return 'toggled'; } },
  };
  const sceneDirector = {
    async startScene(sceneId) { return { ok: true, sceneId }; },
    stopScene() { return true; },
    async loadShot(sceneId, shotId) { if (shotId === 'bad') throw new Error('no shot'); return shotId; },
  };
  const doc = { body: { classList: { contains: (c) => c === 'ui-clean-view' } } };
  const restore = installFacadeHooks({ styleManager, sceneDirector, actions, doc });
  return { records, calls, styleManager, sceneDirector, restore };
}

test('a wrapped method keeps its return value, this and arguments', () => {
  const t = setup();
  assert.deepEqual(t.styleManager.setCameraAngle('top'), { ok: true });
  assert.deepEqual(t.calls, [['angle', 'ui', 'top']]);
  assert.equal(t.styleManager.hud.toggle(), 'toggled');
  assert.equal(t.styleManager.hud.visible, true);
  assert.deepEqual(t.records.map((r) => [r.feature, r.action]), [['ui', 'camera_angle'], ['ui', 'hud_toggle']]);
  assert.deepEqual(t.records[0].args, { angle: 'top' });
  assert.deepEqual(t.records[1].args, { visible: true });
});

test('a wrapped method still throws its original error, and records the failure', () => {
  const records = [];
  const boom = new Error('original failure');
  const target = { run() { throw boom; } };
  wrapMethod(target, 'run', () => ({ feature: 'ui', action: 'orbit', outcome: 'fail' }), (f, a, o) => records.push({ f, a, o }));
  assert.throws(() => target.run(), (error) => error === boom);
  assert.equal(records.length, 1);
  assert.equal(records[0].o.error, boom);
});

test('a describe function that throws never changes the result', () => {
  const warnings = [];
  const original = console.warn;
  console.warn = (m) => warnings.push(m);
  try {
    const target = { run: () => 42 };
    wrapMethod(target, 'run', () => { throw new Error('describe broke'); }, () => {});
    assert.equal(target.run(), 42);
    assert.match(warnings[0], /\[action-log\] facade hook failed/);
  } finally { console.warn = original; }
});

test('a failed result is recorded as a failure with the facade ok:false convention', () => {
  const t = setup();
  t.styleManager.setHudVisible('bad');
  t.styleManager.setHudVisible('on');
  assert.deepEqual(t.records.map((r) => r.outcome), ['fail', 'ok']);
  assert.equal(t.records[1].args.visible, true);
});

test('orbit, detection and clean view record their resulting state', () => {
  const t = setup();
  t.styleManager.setOrbit(true);
  t.styleManager.setDetection({ enabled: true, mode: 'dense', secret: 'x' });
  t.styleManager.toggleCleanView();
  assert.deepEqual(t.records.map((r) => [r.action, r.args]), [
    ['orbit', { enabled: true }],
    ['detection', { enabled: true, mode: 'dense' }],
    ['clean_view', { enabled: true }],
  ]);
});

test('facade calls during a voice tool read as voice with its cause; otherwise user', () => {
  const quiet = setup();
  quiet.styleManager.setOrbit(false);
  assert.deepEqual([quiet.records[0].origin, quiet.records[0].cause], ['user', undefined]);
  const voiced = setup({ voice: 'voiceid' });
  voiced.styleManager.setOrbit(false);
  assert.deepEqual([voiced.records[0].origin, voiced.records[0].cause], ['voice', 'voiceid']);
});

test('async scene methods return their own promise and record on settle', async () => {
  const t = setup();
  const result = await t.sceneDirector.startScene('intro');
  assert.deepEqual(result, { ok: true, sceneId: 'intro' });
  assert.equal(await t.sceneDirector.loadShot('intro', 'one'), 'one');
  await assert.rejects(t.sceneDirector.loadShot('intro', 'bad'), /no shot/);
  assert.equal(t.sceneDirector.stopScene(), true);
  await Promise.resolve();
  assert.deepEqual(t.records.map((r) => [r.feature, r.action, r.outcome, r.origin]), [
    ['scene', 'start', 'ok', 'user'],
    ['scene', 'load_shot', 'ok', 'scene'],
    ['scene', 'load_shot', 'fail', 'scene'],
    ['scene', 'stop', 'ok', 'user'],
  ]);
  assert.deepEqual(t.records[1].args, { sceneId: 'intro', shotId: 'one' });
  assert.equal(typeof t.records[0].ms, 'number');
});

test('restore puts the original methods back; missing targets are skipped', () => {
  const t = setup();
  const wrapped = t.styleManager.setOrbit;
  t.restore();
  assert.notEqual(t.styleManager.setOrbit, wrapped);
  t.styleManager.setOrbit(true);
  assert.equal(t.records.length, 0);
  assert.doesNotThrow(() => installFacadeHooks({ actions: { recordAction() {}, recentActionId: () => null } })());
});
