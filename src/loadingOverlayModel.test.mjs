import test from 'node:test';
import assert from 'node:assert/strict';
import {
  OVERLAY_COLLAPSE_AFTER_MS,
  OVERLAY_MIN_VISIBLE_MS,
  OVERLAY_SHOW_DELAY_MS,
  createLoadingOverlayState,
  dismissLoadingOverlay,
  nextOverlayWakeMs,
  presentLoadingOverlay,
  reduceLoadingOverlay,
  selectFirstLoads,
} from './loadingOverlayModel.js';
import { aggregateLayerLoading } from './loadingFeedback.js';

const traffic = { id: 'traffic', label: 'Traffic', note: '' };
const cctv = { id: 'cctv', label: 'CCTV', note: '' };

/** Drive the reducer through a list of [time, rows, context] samples; returns the last state. */
function run(samples, start = createLoadingOverlayState()) {
  return samples.reduce((state, [at, rows, ctx]) => reduceLoadingOverlay(state, rows, at, ctx), start);
}

test('constants carry the agreed values', () => {
  assert.equal(OVERLAY_SHOW_DELAY_MS, 600);
  assert.equal(OVERLAY_MIN_VISIBLE_MS, 500);
  assert.equal(OVERLAY_COLLAPSE_AFTER_MS, 15000);
});

test('hidden before 600 ms, visible from 600 ms', () => {
  let state = run([[1000, [traffic]], [1599, [traffic]]]);
  assert.equal(presentLoadingOverlay(state, 1599), null);
  state = reduceLoadingOverlay(state, [traffic], 1600);
  assert.equal(presentLoadingOverlay(state, 1600).mode, 'blocking');
  assert.equal(presentLoadingOverlay(state, 1600).title, 'Loading data');
});

test('a load that ends inside 600 ms never shows (rapid toggles do not flash)', () => {
  const state = run([[0, [traffic]], [300, []], [400, [traffic]], [900, [traffic]]]);
  assert.equal(presentLoadingOverlay(state, 900), null);
});

test('once shown it stays for the minimum visible time after loading ends', () => {
  let state = run([[0, [traffic]], [700, [traffic]]]);
  assert.ok(presentLoadingOverlay(state, 700));
  state = reduceLoadingOverlay(state, [], 900);
  assert.ok(presentLoadingOverlay(state, 900), 'held 200 ms after it appeared');
  assert.equal(presentLoadingOverlay(state, 900).rows[0].label, 'Traffic');
  state = reduceLoadingOverlay(state, [], 1200);
  assert.equal(presentLoadingOverlay(state, 1200), null);
});

test('refreshes never trigger the overlay, first loads do', () => {
  const layer = (stats, extra = {}) => ({ id: 'traffic', name: 'Traffic', enabled: true, stats, ...extra });
  const refreshing = aggregateLayerLoading([layer({ loading: true, count: 120, lastUpdate: 5 })]);
  assert.deepEqual(selectFirstLoads(refreshing), []);
  const explicitRefresh = aggregateLayerLoading([layer({ refreshing: true })]);
  assert.deepEqual(selectFirstLoads(explicitRefresh), []);
  const first = aggregateLayerLoading([layer({ loading: true, count: 0 })]);
  assert.deepEqual(selectFirstLoads(first).map((row) => row.id), ['traffic']);
  const reEnabled = aggregateLayerLoading([layer({ count: 9, lastUpdate: 5 }, { lifecycleState: 'enabling' })]);
  assert.deepEqual(selectFirstLoads(reEnabled).map((row) => row.id), ['traffic']);
  const disabling = aggregateLayerLoading([layer({ loading: true }, { lifecycleState: 'disabling' })]);
  assert.deepEqual(selectFirstLoads(disabling), []);
});

test('failed layers stop counting as loading', () => {
  const failed = aggregateLayerLoading([
    { id: 'traffic', name: 'Traffic', enabled: true, stats: { loading: true, error: 'upstream 503' } },
    { id: 'cctv', name: 'CCTV', enabled: true, stats: { loading: true } },
  ]);
  assert.deepEqual(selectFirstLoads(failed).map((row) => row.id), ['cctv']);
});

test('the queue note is carried over and capitalised', () => {
  const summary = aggregateLayerLoading([
    { id: 'traffic', name: 'Traffic', enabled: true, stats: { loading: true, waitLabel: 'queued at the OSM map server · 17 s' } },
  ]);
  const rows = selectFirstLoads(summary);
  assert.equal(rows[0].note, 'queued at the OSM map server · 17 s');
  const state = run([[0, rows], [700, rows]]);
  assert.equal(presentLoadingOverlay(state, 700).rows[0].note, 'Queued at the OSM map server · 17 s');
});

test('collapses to the non-blocking compact card after 15 s of visibility', () => {
  const rows = [traffic, cctv];
  let state = run([[0, rows], [600, rows]]);
  assert.equal(presentLoadingOverlay(state, 15599).mode, 'blocking');
  state = reduceLoadingOverlay(state, rows, 15600);
  const view = presentLoadingOverlay(state, 15600);
  assert.equal(view.mode, 'compact');
  assert.equal(view.title, 'Still loading: Traffic · CCTV');
  assert.equal(view.rows.length, 2);
});

test('dismissal sticks for the batch; a new batch after idle shows again', () => {
  let state = run([[0, [traffic]], [700, [traffic]]]);
  state = dismissLoadingOverlay(state);
  assert.equal(presentLoadingOverlay(state, 700), null);
  state = reduceLoadingOverlay(state, [traffic, cctv], 5000);
  assert.equal(presentLoadingOverlay(state, 5000), null, 'a layer joining the batch stays dismissed');
  state = reduceLoadingOverlay(state, [], 6000);
  state = run([[7000, [traffic]], [7600, [traffic]]], state);
  assert.ok(presentLoadingOverlay(state, 7600));
});

test('splash or a modal keeps it hidden and it appears once they lift', () => {
  let state = run([[0, [traffic], { blocked: true }], [5000, [traffic], { blocked: true }]]);
  assert.equal(presentLoadingOverlay(state, 5000), null);
  state = reduceLoadingOverlay(state, [traffic], 5100, { blocked: false });
  assert.ok(presentLoadingOverlay(state, 5100));
  state = reduceLoadingOverlay(state, [traffic], 5200, { blocked: true });
  assert.equal(presentLoadingOverlay(state, 5200), null);
});

test('elapsed seconds are tracked per row from when each layer began loading', () => {
  const state = run([[0, [traffic]], [700, [traffic]], [4000, [traffic, cctv]], [12400, [traffic, cctv]]]);
  const view = presentLoadingOverlay(state, 12400);
  assert.deepEqual(view.rows.map((row) => [row.label, row.seconds]), [['Traffic', 12], ['CCTV', 8]]);
  assert.equal(view.announcement, 'Loading data: Traffic, CCTV');
});

test('a layer that finishes is dropped from the list', () => {
  const state = run([[0, [traffic, cctv]], [700, [traffic, cctv]], [900, [cctv]]]);
  assert.deepEqual(presentLoadingOverlay(state, 900).rows.map((row) => row.id), ['cctv']);
});

test('wake timing: show delay, one-second ticks, hold, nothing when idle', () => {
  assert.equal(nextOverlayWakeMs(createLoadingOverlayState(), 0), null);
  const pending = run([[0, [traffic]]]);
  assert.equal(nextOverlayWakeMs(pending, 100), 500);
  const blockedLong = run([[0, [traffic], { blocked: true }]]);
  assert.equal(nextOverlayWakeMs(blockedLong, 5000), 1000);
  const shown = run([[0, [traffic]], [700, [traffic]]]);
  assert.equal(nextOverlayWakeMs(shown, 1200), 500);
  assert.equal(nextOverlayWakeMs(dismissLoadingOverlay(shown), 1200), null);
});
