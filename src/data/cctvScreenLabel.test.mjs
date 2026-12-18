import assert from 'node:assert/strict';
import test from 'node:test';
import { calloutRecords } from './cctvGroupBadges.js';
import { isScreenOpen, withoutOpenScreenRecord } from './cctvScreenLabel.js';

const rec = (id, projection = null) => ({ camera: { id, name: `Cam ${id} example.test` }, projection });
const clusteredIds = new Set();
const callouts = (records, activeRecord, badgeMode = false) =>
  withoutOpenScreenRecord(calloutRecords(records, { badgeMode, activeRecord, clusteredIds }), activeRecord);

test('open screen with live frames drops only that camera from the callouts', () => {
  const a = rec('a', { planeShown: true, liveFrames: true });
  const out = callouts([a, rec('b')], a);
  assert.deepEqual(out.map((r) => r.camera.id), ['b']);
});

test('open screen showing the placeholder (stalled, loading, error) also drops its callout', () => {
  const a = rec('a', { planeShown: true, liveFrames: false });
  assert.deepEqual(callouts([a, rec('b')], a).map((r) => r.camera.id), ['b']);
  assert.deepEqual(callouts([a], a, true), [], 'badge mode: no callout either');
});

test('closed screen or no active camera keeps every callout', () => {
  const records = [rec('a'), rec('b')];
  assert.equal(withoutOpenScreenRecord(records, null), records);
  assert.equal(withoutOpenScreenRecord(records, rec('a', { planeShown: false })), records);
  assert.equal(isScreenOpen(undefined), false);
  const a = rec('a', { planeShown: false });
  assert.deepEqual(callouts([a, rec('b')], a).map((r) => r.camera.id), ['a', 'b']);
});

test('other cameras keep their callouts while one screen is open', () => {
  const a = rec('a', { planeShown: true });
  const others = [rec('b'), rec('c', { planeShown: false })];
  assert.deepEqual(callouts([a, ...others], a).map((r) => r.camera.id), ['b', 'c']);
});
