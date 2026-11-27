import { test } from 'node:test';
import assert from 'node:assert/strict';
import { POSE_QUIET_MS, createPoseSettler, isInvertedPose, readCameraPose } from './actionCameraPose.js';

const RAD = Math.PI / 180;

function fakeCamera(over = {}) {
  const handlers = { start: new Set(), end: new Set() };
  const evt = (key) => ({ addEventListener: (fn) => { handlers[key].add(fn); return () => handlers[key].delete(fn); } });
  return {
    handlers,
    fire: (key) => [...handlers[key]].forEach((fn) => fn()),
    moveStart: evt('start'),
    moveEnd: evt('end'),
    positionCartographic: { latitude: -7.2575 * RAD, longitude: 112.7521 * RAD, height: 1234.56 },
    positionWC: { x: 0, y: 0, z: 2 },
    upWC: { x: 0, y: 0, z: 1 },
    heading: 370 * RAD, pitch: -45.04 * RAD, roll: 359.9 * RAD,
    ...over,
  };
}

function fakeTimers() {
  const pending = new Map();
  let id = 0;
  return {
    setTimer: (fn, ms) => { pending.set(++id, { fn, ms }); return id; },
    clearTimer: (i) => pending.delete(i),
    fire: (ms) => [...pending].filter(([, t]) => t.ms === ms).forEach(([i, t]) => { pending.delete(i); t.fn(); }),
    count: () => pending.size,
  };
}

test('readCameraPose rounds and normalizes angles', () => {
  const pose = readCameraPose(fakeCamera());
  assert.deepEqual(pose, { lat: -7.2575, lon: 112.7521, h: 1235, heading: 10, pitch: -45, roll: -0.1, upDot: 1 });
});

test('readCameraPose rounds lat/lon to 5 decimals, h to 1 m, upDot to 2', () => {
  const pose = readCameraPose(fakeCamera({
    positionCartographic: { latitude: 0.123456789 * RAD, longitude: 0.987654321 * RAD, height: 0.4 },
    upWC: { x: 0.6, y: 0, z: 0.8 }, positionWC: { x: 0.1, y: 0, z: 0.7 },
  }));
  assert.equal(pose.lat, 0.12346);
  assert.equal(pose.lon, 0.98765);
  assert.equal(pose.h, 0);
  assert.equal(pose.upDot, 0.88);
});

test('readCameraPose uses the ellipsoid surface normal when given', () => {
  const ellipsoid = { geodeticSurfaceNormal: () => ({ x: 0, y: 0, z: -1 }) };
  assert.equal(readCameraPose(fakeCamera(), ellipsoid).upDot, -1);
});

test('readCameraPose returns null for an unreadable camera', () => {
  assert.equal(readCameraPose({}), null);
  assert.equal(readCameraPose(fakeCamera({ heading: Number.NaN })), null);
});

test('isInvertedPose edges', () => {
  assert.equal(isInvertedPose({ upDot: -0.1, roll: 0 }), false);
  assert.equal(isInvertedPose({ upDot: -0.11, roll: 0 }), true);
  assert.equal(isInvertedPose({ upDot: 1, roll: 100 }), false);
  assert.equal(isInvertedPose({ upDot: 1, roll: -100.1 }), true);
  assert.equal(isInvertedPose({ upDot: 0.9, roll: 5 }), false);
  assert.equal(isInvertedPose(null), false);
});

test('settler resolves on moveEnd after a moveStart', async () => {
  const camera = fakeCamera();
  const t = fakeTimers();
  const settler = createPoseSettler({ camera, ...t });
  const promise = settler.settle();
  camera.fire('start');
  t.fire(POSE_QUIET_MS);
  camera.fire('end');
  const pose = await promise;
  assert.equal(pose.settled, true);
  assert.equal(camera.handlers.start.size + camera.handlers.end.size, 0, 'listeners are removed');
  assert.equal(t.count(), 0, 'timers are cleared');
});

test('settler: a flight that already finished settles at once', async () => {
  const camera = fakeCamera();
  const settler = createPoseSettler({ camera, ...fakeTimers() });
  camera.fire('start');
  camera.fire('end');
  assert.equal((await settler.settle()).settled, true);
});

test('settler: a quiet camera is read after 400 ms', async () => {
  const camera = fakeCamera();
  const t = fakeTimers();
  const promise = createPoseSettler({ camera, ...t }).settle();
  t.fire(POSE_QUIET_MS);
  assert.equal((await promise).settled, true);
});

test('settler: a camera that never stops gives settled:false at the timeout', async () => {
  const camera = fakeCamera();
  const t = fakeTimers();
  const promise = createPoseSettler({ camera, ...t }).settle({ timeoutMs: 60_000 });
  camera.fire('start');
  t.fire(60_000);
  const pose = await promise;
  assert.equal(pose.settled, false);
  assert.equal(pose.lat, -7.2575);
});
