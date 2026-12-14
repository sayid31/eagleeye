import test from 'node:test';
import assert from 'node:assert/strict';
import { ambientCardsAllowed, calloutRecords, clusteredCameraIds, iconCollapsed } from './cctvGroupBadges.js';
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
  assert.equal(calloutRecords(records, { badgeMode: false, activeRecord: records[0], clusteredIds }), records);
});

test('ambient cards are allowed exactly when no pin is shown', () => {
  assert.equal(ambientCardsAllowed(true), false);
  assert.equal(ambientCardsAllowed(false), true);
});
