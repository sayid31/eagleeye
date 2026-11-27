import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installActionLogging, layerOrigin, trackedLayerId } from './actionListeners.js';

const RAD = Math.PI / 180;

function evt() {
  const handlers = new Set();
  return {
    handlers,
    addEventListener: (fn) => { handlers.add(fn); return () => handlers.delete(fn); },
    fire: () => [...handlers].forEach((fn) => fn()),
  };
}

function setup({ voice = null, tracked = null, lastNav = null } = {}) {
  const records = [];
  const logged = [];
  let voiceId = voice;
  const actions = {
    attachActionViewer: () => {},
    recordAction: (feature, action, options = {}) => { records.push({ feature, action, ...options }); return 'id'; },
    recentActionId: (feature) => (feature === 'voice' ? voiceId : null),
    lastNavigationActionId: () => lastNav,
  };
  let listener = null;
  const dataManager = {
    subscribe: (fn) => { listener = fn; return () => { listener = null; }; },
    getTrackedInfo: (id) => (id === tracked ? { id: 'x' } : null),
  };
  const camera = {
    moveEnd: evt(), moveStart: evt(),
    positionCartographic: { latitude: 0.1, longitude: 0.2, height: 1000 }, positionWC: { x: 0, y: 0, z: 1 },
    upWC: { x: 0, y: 0, z: 1 }, heading: 0, pitch: -0.5, roll: 0,
  };
  const viewer = { camera, scene: {}, trackedEntity: undefined, trackedEntityChanged: evt() };
  const win = new EventTarget();
  const styleManager = { activeStyle: 'normal' };
  const dispose = installActionLogging({ viewer, dataManager, styleManager, actions, win, log: (e) => logged.push(e), doc: {} });
  return {
    records, logged, viewer, camera, win, dispose, setVoice: (v) => { voiceId = v; },
    change: (c) => listener(c),
    emit: (type, detail) => win.dispatchEvent(new CustomEvent(type, { detail })),
    hasListener: () => listener !== null,
  };
}

test('layer visibility changes record on/off with their origin', () => {
  const t = setup();
  t.change({ type: 'visibility', layerId: 'flights', enabled: true, origin: 'user' });
  t.change({ type: 'visibility', layerId: 'flights', enabled: false, origin: 'programmatic' });
  t.change({ type: 'visibility', layerId: 'cctv', enabled: true, origin: 'context-restore' });
  t.change({ type: 'visibility-will-change', layerId: 'cctv', enabled: true, origin: 'user' });
  assert.deepEqual(t.records.map((r) => [r.feature, r.action, r.args.layerId, r.origin]), [
    ['layer', 'on', 'flights', 'user'],
    ['layer', 'off', 'flights', 'system'],
    ['layer', 'on', 'cctv', 'context-restore'],
  ]);
});

test('a voice layer toggle carries the voice tool call as its cause', () => {
  const t = setup({ voice: 'voiceid' });
  t.change({ type: 'visibility', layerId: 'flights', enabled: true, origin: 'voice' });
  assert.deepEqual([t.records[0].origin, t.records[0].cause], ['voice', 'voiceid']);
});

test('failed, cancelled and blocked layer requests keep their outcome', () => {
  const t = setup();
  t.change({ type: 'visibility-failed', layerId: 'traffic', phase: 'enable', error: new Error('upstream down'), origin: 'user' });
  t.change({ type: 'visibility-cancelled', layerId: 'traffic', origin: 'user' });
  t.change({ type: 'visibility-blocked', layerId: 'traffic', reason: 'cockpit active', origin: 'user' });
  assert.deepEqual(t.records.map((r) => [r.action, r.outcome]), [['failed', 'fail'], ['cancelled', 'cancelled'], ['blocked', 'fail']]);
  assert.equal(t.records[0].result.reason, 'enable');
  assert.equal(t.records[0].error.message, 'upstream down');
  assert.equal(t.records[2].result.reason, 'cockpit active');
});

test('style changes record the style and the previous one', () => {
  const t = setup();
  t.emit('gev:style-change', { style: 'noir' });
  t.emit('gev:style-change', { style: 'thermal' });
  assert.deepEqual(t.records.map((r) => [r.feature, r.action, r.args.style, r.args.from, r.origin]), [
    ['style', 'change', 'noir', 'normal', 'user'],
    ['style', 'change', 'thermal', 'noir', 'user'],
  ]);
});

test('a style change during a voice tool call reads as voice with its cause', () => {
  const t = setup({ voice: 'voiceid' });
  t.emit('gev:style-change', { style: 'noir' });
  assert.deepEqual([t.records[0].origin, t.records[0].cause], ['voice', 'voiceid']);
});

test('map stack: ready records the switch, switching is skipped, error is a failure', () => {
  const t = setup();
  t.emit('gev:map-stack-changed', { status: 'switching', activeId: 'osm' });
  t.emit('gev:map-stack-changed', { status: 'ready', activeId: 'esri' });
  t.emit('gev:map-stack-changed', { status: 'ready', activeId: 'esri' });
  t.emit('gev:map-stack-changed', { status: 'error', activeId: 'osm', lastError: 'tiles unreachable' });
  assert.deepEqual(t.records.map((r) => [r.feature, r.args.stack, r.args.from, r.outcome]), [
    ['mapstack', 'esri', undefined, 'ok'],
    ['mapstack', 'osm', 'esri', 'fail'],
  ]);
  assert.equal(t.records[1].error, 'tiles unreachable');
});

test('selection and share restore are recorded', () => {
  const t = setup();
  t.emit('gev:entity-selected', { layerId: 'earthquakes', kind: 'quake', id: 'eq1' });
  t.emit('gev:initial-share-restore-settled', { status: 'settled', share: { camera: 'applied' }, layers: ['a', 'b'] });
  t.emit('gev:initial-share-restore-settled', { status: 'failed', error: 'bad link', layers: [] });
  t.emit('gev:initial-share-restore-settled', { status: 'destroyed' });
  assert.deepEqual(t.records[0].args, { layerId: 'earthquakes', kind: 'quake', entityId: 'eq1' });
  assert.deepEqual([t.records[1].action, t.records[1].origin, t.records[1].result], ['restore', 'share-restore', { layerCount: 2, camera: true }]);
  assert.deepEqual([t.records[2].outcome, t.records[2].error], ['fail', 'bad link']);
  assert.equal(t.records.length, 3);
});

test('tracking start and stop come from trackedEntityChanged', () => {
  const t = setup({ tracked: 'flights' });
  t.viewer.trackedEntity = { id: 'abc123' };
  t.viewer.trackedEntityChanged.fire();
  t.viewer.trackedEntity = undefined;
  t.viewer.trackedEntityChanged.fire();
  assert.deepEqual(t.records.map((r) => [r.feature, r.action, r.args.layerId]), [['track', 'start', 'flights'], ['track', 'stop', 'flights']]);
  assert.equal(t.records[0].args.entityId, 'abc123');
});

test('cockpit mode is a track start and stop pair', () => {
  const t = setup();
  t.emit('gev:cockpit-mode-changed', { active: true, subjectId: 'ab12cd', layerId: 'military' });
  t.emit('gev:cockpit-mode-changed', { active: false, subjectId: null, layerId: null });
  assert.deepEqual(t.records.map((r) => [r.action, r.args?.layerId, r.result?.reason]), [['start', 'military', undefined], ['stop', undefined, 'cockpit_exit']]);
});

test('the inverted detector fires once, with the pose and the last navigation as cause', () => {
  const t = setup({ lastNav: 'navid' });
  t.camera.moveEnd.fire();
  assert.equal(t.records.length, 0, 'an upright camera records nothing');
  t.camera.upWC = { x: 0, y: 0, z: -1 };
  t.camera.moveEnd.fire();
  t.camera.moveEnd.fire();
  assert.equal(t.records.length, 1);
  const [record] = t.records;
  assert.deepEqual([record.feature, record.action, record.outcome, record.cause], ['camera', 'inverted', 'fail', 'navid']);
  assert.equal(record.pose.upDot, -1);
  assert.equal(record.pose.settled, true);
  assert.equal(t.logged.length, 1);
  assert.deepEqual([t.logged[0].level, t.logged[0].source, t.logged[0].code], ['warn', 'map', 'map.camera_inverted']);
});

test('a roll past 100 degrees counts as inverted', () => {
  const t = setup();
  t.camera.roll = 120 * RAD;
  t.camera.moveEnd.fire();
  assert.equal(t.records[0].pose.roll, 120);
});

test('a listener that throws never reaches the emitter, and dispose removes everything', () => {
  const t = setup();
  const original = console.warn;
  console.warn = () => {};
  try {
    t.emit('gev:style-change', { get style() { throw new Error('bad detail'); } });
    t.change(null);
  } finally { console.warn = original; }
  assert.equal(t.records.length, 0);
  t.dispose();
  assert.equal(t.hasListener(), false);
  assert.equal(t.camera.moveEnd.handlers.size, 0);
  assert.equal(t.viewer.trackedEntityChanged.handlers.size, 0);
  t.emit('gev:style-change', { style: 'noir' });
  assert.equal(t.records.length, 0);
});

test('layerOrigin and trackedLayerId helpers', () => {
  assert.deepEqual(['user', 'voice', 'tool', 'programmatic', 'voice-duck', undefined].map(layerOrigin), ['user', 'voice', 'tool', 'system', 'system', 'system']);
  assert.equal(trackedLayerId({ getTrackedInfo: (id) => (id === 'satellites' ? {} : null) }), 'satellites');
  assert.equal(trackedLayerId({ getTrackedInfo: () => { throw new Error('boom'); } }), undefined);
});
