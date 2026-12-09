import test from 'node:test';
import assert from 'node:assert/strict';
import {
  OVERLAY_COLLAPSE_AFTER_MS,
  OVERLAY_MIN_VISIBLE_MS,
  OVERLAY_SHOW_DELAY_MS,
  closeLoadingOverlay,
  createLoadingOverlayState,
  dismissLoadingOverlay,
  nextOverlayWakeMs,
  presentLoadingOverlay,
  reduceLoadingOverlay,
  selectFirstLoads,
  trackSwitchedOn,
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

test('dismissal keeps the compact card for the batch; closing it hides it; a new batch after idle shows again', () => {
  let state = run([[0, [traffic]], [700, [traffic]]]);
  state = dismissLoadingOverlay(state);
  assert.equal(presentLoadingOverlay(state, 700).mode, 'compact', 'still visible, no scrim');
  state = reduceLoadingOverlay(state, [traffic, cctv], 5000);
  const joined = presentLoadingOverlay(state, 5000);
  assert.equal(joined.mode, 'compact', 'a layer joining the batch stays compact');
  assert.equal(joined.rows.length, 2);
  state = reduceLoadingOverlay(state, [], 6000);
  assert.equal(presentLoadingOverlay(state, 6000), null, 'gone when every load finished');
  state = run([[7000, [traffic]], [7600, [traffic]]], state);
  assert.equal(presentLoadingOverlay(state, 7600).mode, 'blocking', 'a new batch blocks again');

  state = closeLoadingOverlay(dismissLoadingOverlay(state));
  assert.equal(presentLoadingOverlay(state, 8000), null);
  state = reduceLoadingOverlay(state, [traffic, cctv], 9000);
  assert.equal(presentLoadingOverlay(state, 9000), null, 'closed for the rest of the batch');
  state = reduceLoadingOverlay(state, [], 10000);
  state = run([[11000, [traffic]], [11600, [traffic]]], state);
  assert.ok(presentLoadingOverlay(state, 11600), 'and shown again for the next batch');
});

test('switch-on cycle: a re-enable whose stale count looks like a refresh still shows the overlay', () => {
  // Regression: traffic keeps count and lastUpdate across a disable, so after the
  // first enable settles, its re-fetch normalised to refresh=true and was dropped.
  const stale = { count: 120, lastUpdate: 5 };
  const sample = (lifecycleState, stats, enabled = lifecycleState !== 'disabled') => aggregateLayerLoading([
    { id: 'traffic', name: 'Traffic', enabled, lifecycleState, stats },
  ]);
  const cycle = [
    ['enabling', { loading: true, count: 0 }, 0],
    ['enabled', { loading: true, count: 0 }, 100],
    ['enabled', { loading: false, ...stale }, 2000],
    ['disabled', { loading: false, ...stale }, 3000],
    ['enabling', { loading: true, ...stale }, 4000],
    ['enabled', { loading: true, ...stale }, 4100],
    ['enabled', { loading: true, ...stale }, 4800],
  ];
  let switchedOn = {};
  let state = createLoadingOverlayState();
  const shown = [];
  for (const [lifecycle, stats, at] of cycle) {
    const summary = sample(lifecycle, stats);
    switchedOn = trackSwitchedOn(switchedOn, summary);
    const rows = selectFirstLoads(summary, switchedOn);
    state = reduceLoadingOverlay(state, rows, at);
    shown.push(Boolean(presentLoadingOverlay(state, at)));
  }
  assert.deepEqual(shown, [false, false, false, false, false, false, true]);
  // The pre-fix selection (no switch-on memory) is what dropped the re-enable.
  assert.deepEqual(selectFirstLoads(sample('enabled', { loading: true, ...stale })), []);
});

test('switch-on tracking ends once the layer settles, so later polling refreshes never count', () => {
  const layer = (lifecycleState, stats) => ({ id: 'traffic', name: 'Traffic', enabled: true, lifecycleState, stats });
  const stale = { count: 120, lastUpdate: 5 };
  let switchedOn = trackSwitchedOn({}, aggregateLayerLoading([layer('enabling', { loading: true, ...stale })]));
  assert.deepEqual(Object.keys(switchedOn), ['traffic']);
  const loading = aggregateLayerLoading([layer('enabled', { loading: true, ...stale })]);
  switchedOn = trackSwitchedOn(switchedOn, loading);
  assert.deepEqual(selectFirstLoads(loading, switchedOn).map((row) => row.id), ['traffic']);
  switchedOn = trackSwitchedOn(switchedOn, aggregateLayerLoading([layer('enabled', { loading: false, ...stale })]));
  assert.deepEqual(switchedOn, {});
  const poll = aggregateLayerLoading([layer('enabled', { loading: true, ...stale })]);
  assert.deepEqual(selectFirstLoads(poll, trackSwitchedOn(switchedOn, poll)), [], 'a periodic refresh does not count');
});

test('a re-enabled layer that reports refreshing while it shows data is a refresh', () => {
  const layer = (lifecycleState, stats) => ({ id: 'cctv', name: 'CCTV', enabled: true, lifecycleState, stats });
  const first = aggregateLayerLoading([layer('enabling', { count: 40, lastUpdate: 5 })]);
  const switchedOn = trackSwitchedOn({}, first);
  const revalidating = aggregateLayerLoading([layer('enabled', { refreshing: true, count: 40, lastUpdate: 5 })]);
  assert.deepEqual(selectFirstLoads(revalidating, trackSwitchedOn(switchedOn, revalidating)), []);
});

test('an instant cache hit under 600 ms never shows the overlay', () => {
  const state = run([[0, [traffic]], [250, [traffic]], [500, []]]);
  assert.equal(presentLoadingOverlay(state, 500), null);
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
  assert.equal(nextOverlayWakeMs(dismissLoadingOverlay(shown), 1200), 500, 'the compact card keeps counting seconds');
  assert.equal(nextOverlayWakeMs(closeLoadingOverlay(shown), 1200), null);
});

test('a new-area load of a layer that already shows data triggers the overlay, not the refresh', () => {
  const layer = (stats) => ({ id: 'traffic', name: 'Traffic', enabled: true, stats });
  const newArea = aggregateLayerLoading([layer({ loading: true, count: 120, lastUpdate: 5, viewLoading: true })]);
  assert.equal(newArea.refresh, false);
  assert.deepEqual(selectFirstLoads(newArea).map((row) => row.id), ['traffic']);
  const periodic = aggregateLayerLoading([layer({ loading: true, count: 120, lastUpdate: 5 })]);
  assert.equal(periodic.refresh, true);
  assert.deepEqual(selectFirstLoads(periodic), []);
  const idle = aggregateLayerLoading([layer({ loading: false, count: 120, viewLoading: true })]);
  assert.deepEqual(selectFirstLoads(idle), []);
});
