import assert from 'node:assert/strict';
import test from 'node:test';
import { CCTV_PROJECTION_OVERLAY_SOURCE_ID } from './cctvConstants.js';
import { calloutRecords } from './cctvGroupBadges.js';
import { isScreenShowingLive, syncProjectionLabel, withoutLiveScreenRecord } from './cctvScreenLabel.js';
import { S } from './cctvState.js';

const rec = (id, projection = null) => ({ camera: { id, name: `Cam ${id} example.test` }, projection });
const open = (extra = {}) => ({ planeShown: true, liveFrames: true, ...extra });
const clusteredIds = new Set();

test('open screen with live frames drops only that camera from the callouts', () => {
  const a = rec('a', open());
  const b = rec('b');
  const out = withoutLiveScreenRecord(calloutRecords([a, b], { badgeMode: false, activeRecord: a, clusteredIds }), a);
  assert.deepEqual(out.map((r) => r.camera.id), ['b']);
});

test('badge mode: the active camera with a live screen gets no callout', () => {
  const a = rec('a', open());
  const out = withoutLiveScreenRecord(calloutRecords([a], { badgeMode: true, activeRecord: a, clusteredIds }), a);
  assert.deepEqual(out, []);
});

test('closed screen, placeholder screen or no active camera keep every callout', () => {
  const records = [rec('a'), rec('b')];
  assert.equal(withoutLiveScreenRecord(records, null), records);
  assert.equal(withoutLiveScreenRecord(records, rec('a', open({ planeShown: false }))), records);
  assert.equal(withoutLiveScreenRecord(records, rec('a', open({ liveFrames: false }))), records);
  assert.equal(isScreenShowingLive(undefined), false);
});

function fakeHost() {
  const calls = [];
  return {
    calls,
    setEntries: (id, entries) => calls.push(['set', id, entries.length]),
    setVisible: (id, v) => calls.push(['visible', id, v]),
    clearSource: (id) => calls.push(['clear', id]),
  };
}

test('plane label shows without live frames, hides on live frames, returns when the screen closes or fails', () => {
  const host = fakeHost();
  const saved = [S._cctvOverlayHost, S._projectionOverlayOwnerId];
  S._cctvOverlayHost = host;
  S._projectionOverlayOwnerId = null;
  try {
    const runtime = { cameraId: 'a', overlayEntry: { id: 'a' }, planeShown: true, liveFrames: false };
    syncProjectionLabel(runtime);
    assert.equal(S._projectionOverlayOwnerId, 'a', 'placeholder screen keeps its label');
    runtime.liveFrames = true;
    syncProjectionLabel(runtime);
    assert.equal(S._projectionOverlayOwnerId, null, 'live frames remove the label');
    assert.deepEqual(host.calls.at(-1), ['visible', CCTV_PROJECTION_OVERLAY_SOURCE_ID, false]);
    runtime.liveFrames = false;
    syncProjectionLabel(runtime);
    assert.equal(S._projectionOverlayOwnerId, 'a', 'video failing brings the label back');
    runtime.planeShown = false;
    syncProjectionLabel(runtime);
    assert.equal(S._projectionOverlayOwnerId, null);
  } finally {
    [S._cctvOverlayHost, S._projectionOverlayOwnerId] = saved;
  }
});
