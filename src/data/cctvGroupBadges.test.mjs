import test from 'node:test';
import assert from 'node:assert/strict';
import { ambientCardsAllowed, badgeHoldsCamera, calloutRecords, nearAnyPin, clusteredCameraIds, iconCollapsed } from './cctvGroupBadges.js';
import { iconShouldShow } from './cctvPlaneIconOcclusion.js';

test('selected camera is always an individual icon', () => {
  assert.equal(iconCollapsed(true, 'a', ['a']), false);
  assert.equal(iconCollapsed(true, 'b', ['a', null]), true);
  assert.equal(iconCollapsed(false, 'b', []), false);
});

test('ambient cards are hidden in pin mode and return when it is off', () => {
  assert.equal(ambientCardsAllowed(true), false);
  assert.equal(ambientCardsAllowed(false), true);
});

test('a collapsed record is hidden by the shared icon rule', () => {
  assert.equal(iconShouldShow({ groupCollapsed: true }), false);
  assert.equal(iconShouldShow({ groupCollapsed: false, horizonVisible: true }), true);
  assert.equal(iconShouldShow({ horizonVisible: false }), false);
});

const fakeCamera = (n) => ({ id: `cam-${n}.example.test` });
const fakeRecord = (n) => ({ camera: fakeCamera(n) });

test('clusteredCameraIds covers only pins that show a count above one', () => {
  const crowd = Array.from({ length: 96 }, (_, n) => fakeCamera(n));
  const ids = clusteredCameraIds([
    { count: 96, cameras: crowd },
    { count: 1, cameras: [fakeCamera(500)] },
  ]);
  assert.equal(ids.size, 96);
  assert.equal(ids.has('cam-0.example.test'), true);
  assert.equal(ids.has('cam-500.example.test'), false);
});

test('callouts: a camera under a count pin gets none, a singleton keeps its own', () => {
  const crowd = Array.from({ length: 96 }, (_, n) => fakeCamera(n));
  const clusteredIds = clusteredCameraIds([{ count: 96, cameras: crowd }]);
  const records = [...crowd.map((camera) => ({ camera })), fakeRecord(500)];
  assert.deepEqual(calloutRecords(records, { badgeMode: true, activeRecord: records[0], clusteredIds }), []);
  assert.deepEqual(calloutRecords(records, { badgeMode: true, activeRecord: records[96], clusteredIds }), [records[96]]);
  assert.deepEqual(calloutRecords(records, { badgeMode: true, activeRecord: null, clusteredIds }), []);
  assert.equal(calloutRecords(records, { badgeMode: false, activeRecord: null, clusteredIds: new Set() }), records);
});

test('ambient cards are allowed exactly when no pin is shown', () => {
  assert.equal(ambientCardsAllowed(true), false);
  assert.equal(ambientCardsAllowed(false), true);
});

test('callouts: the active leader of a 96 cluster has none in individual mode either', () => {
  const crowd = Array.from({ length: 96 }, (_, n) => fakeCamera(n));
  const records = [...crowd.map((camera) => ({ camera })), fakeRecord(500)];
  const clusteredIds = clusteredCameraIds([{ count: 96, cameras: crowd }]);
  const out = calloutRecords(records, { badgeMode: false, activeRecord: records[0], clusteredIds });
  assert.equal(out.length, 1);
  assert.equal(out[0], records[96]);
});

test('callouts: a camera drawn over a count pin is dropped by the live pin check, whatever the mode', () => {
  const records = [fakeRecord(1), fakeRecord(2)];
  const underPin = (record) => record === records[0];
  const base = { activeRecord: records[0], clusteredIds: new Set(), underPin };
  assert.deepEqual(calloutRecords(records, { ...base, badgeMode: true }), []);
  assert.deepEqual(calloutRecords(records, { ...base, badgeMode: false }), [records[1]]);
  assert.deepEqual(calloutRecords(records, { ...base, badgeMode: true, activeRecord: records[1] }), [records[1]]);
});

test('nearAnyPin and badgeHoldsCamera', () => {
  assert.equal(nearAnyPin({ x: 10, y: 10 }, [{ x: 40, y: 50 }], 50), true);
  assert.equal(nearAnyPin({ x: 10, y: 10 }, [{ x: 40, y: 50 }], 49), false);
  assert.equal(nearAnyPin({ x: 0, y: 0 }, [], 50), false);
  const badge = { cameras: [fakeCamera(1), fakeCamera(2)] };
  assert.equal(badgeHoldsCamera(badge, 'cam-2.example.test'), true);
  assert.equal(badgeHoldsCamera(badge, 'cam-9.example.test'), false);
  assert.equal(badgeHoldsCamera(badge, null), false);
});
