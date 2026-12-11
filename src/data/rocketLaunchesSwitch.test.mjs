import test from 'node:test';
import assert from 'node:assert/strict';
import { missionEntityVisual } from './rocketLaunchesDim.js';
import {
  MISSION_PICK_RADIUS_PX,
  missionHitIds,
  missionPickRows,
  missionPositionLabel,
  missionStepOrder,
  stepMission,
} from './rocketLaunchesSwitch.js';

const launches = [
  { id: 'a', name: 'Alpha 1', launchTime: '2026-12-01T10:00:00Z', provider: 'P', lat: 1, lon: 1, payloads: [], recoveryStages: [] },
  { id: 'b', name: 'Beta 2', launchTime: '2026-12-05T10:00:00Z', provider: 'P', lat: 1, lon: 1, payloads: [], recoveryStages: [] },
  { id: 'c', name: 'Gamma 3', launchTime: '2026-12-03T10:00:00Z', provider: 'P', lat: 1, lon: 1, payloads: [], recoveryStages: [] },
];

test('missionHitIds keeps picked order, drops duplicates and adds markers inside the radius', () => {
  const markers = [{ id: 'b', x: 103, y: 100 }, { id: 'c', x: 100, y: 101 }, { id: 'far', x: 140, y: 100 }];
  assert.deepEqual(missionHitIds(['a', null, 'a'], markers, { x: 100, y: 100 }), ['a', 'c', 'b']);
  assert.deepEqual(missionHitIds([], markers, { x: 100, y: 100 }, 1.5), ['c']);
  assert.deepEqual(missionHitIds([], markers, { x: 300, y: 300 }), []);
  assert.ok(MISSION_PICK_RADIUS_PX > 3);
});

test('a single hit stays a single id so no popover is needed', () => {
  assert.deepEqual(missionHitIds(['a'], [{ id: 'a', x: 100, y: 100 }], { x: 101, y: 100 }), ['a']);
});

test('missionPickRows gives name and date and skips unknown ids', () => {
  assert.deepEqual(missionPickRows(launches, ['c', 'zzz', 'a']), [
    { id: 'c', name: 'Gamma 3', date: '2026-12-03' },
    { id: 'a', name: 'Alpha 1', date: '2026-12-01' },
  ]);
});

test('stepMission walks the roster order and wraps at both ends', () => {
  const order = missionStepOrder(launches);
  assert.deepEqual(order, ['b', 'c', 'a']);
  assert.deepEqual(stepMission(launches, 'b', 1), { id: 'c', position: 2, total: 3 });
  assert.deepEqual(stepMission(launches, 'a', 1), { id: 'b', position: 1, total: 3 });
  assert.deepEqual(stepMission(launches, 'b', -1), { id: 'a', position: 3, total: 3 });
  assert.deepEqual(stepMission(launches, null, 1), { id: null, position: 0, total: 3 });
});

test('missionPositionLabel reads "N of M" and is empty without a selection', () => {
  assert.equal(missionPositionLabel(launches, 'c'), '2 of 3');
  assert.equal(missionPositionLabel(launches, null), '');
});

test('switching selection from a dimmed dot swaps selected and dimmed roles', () => {
  assert.equal(missionEntityVisual('rocket-launch:b', 'a').role, 'dimmed');
  assert.equal(missionEntityVisual('rocket-launch:b', 'b').role, 'selected');
  assert.equal(missionEntityVisual('rocket-launch:a', 'b').role, 'dimmed');
  assert.equal(missionEntityVisual('rocket-orbit:a', 'b').show, false);
});
