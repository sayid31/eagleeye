import test from 'node:test';
import assert from 'node:assert/strict';
import {
  OSM_WAIT_REVEAL_MS,
  OSM_WAIT_TYPICAL_MS,
  osmWaitLabel,
} from './trafficWaitFeedback.js';
import { trafficFeedPresentation } from './trafficFlow.js';
import {
  aggregateLayerLoading,
  createLoadingFeedbackState,
  normalizeLayerLoading,
  presentLoadingFeedback,
} from '../loadingFeedback.js';

const LIVE_CLAIM = /\bLIVE\b|\bGPS\b|\breal[- ]?time\b/;

test('no wait copy while no fetch is in flight or the wait is still short', () => {
  assert.equal(osmWaitLabel(null, 10_000), null);
  assert.equal(osmWaitLabel(undefined, 10_000), null);
  assert.equal(osmWaitLabel(1000, Number.NaN), null);
  assert.equal(osmWaitLabel(1000, 1000 + OSM_WAIT_REVEAL_MS - 1), null);
});

test('a queued fetch names the OSM queue and counts elapsed seconds', () => {
  assert.equal(
    osmWaitLabel(0, OSM_WAIT_REVEAL_MS),
    'queued at the OSM map server · 4 s (typically ±45)',
  );
  assert.equal(
    osmWaitLabel(5000, 5000 + 12_900),
    'queued at the OSM map server · 12 s (typically ±45)',
  );
});

test('past the typical queue the copy stops promising a 45 s ceiling', () => {
  const label = osmWaitLabel(0, OSM_WAIT_TYPICAL_MS + 3000);
  assert.equal(label, 'OSM map server still queued · 48 s');
  assert.ok(!label.includes('biasanya'));
});

test('a clock that runs backwards never yields a negative counter', () => {
  assert.equal(osmWaitLabel(50_000, 10_000), null);
});

test('the traffic chip copy never carries the OSM queue note; the overlay does', () => {
  const waitLabel = osmWaitLabel(0, 20_000);
  const keyless = trafficFeedPresentation({ liveMode: false, fetching: true, waitLabel });
  assert.equal(keyless.loadingLabel, 'SIMULATION — add a TomTom key for live');
  assert.ok(!LIVE_CLAIM.test(keyless.loadingLabel));
  assert.equal(keyless.error, null);
  const keyed = trafficFeedPresentation({ liveMode: true, fetching: true, waitLabel });
  assert.equal(keyed.loadingLabel, 'syncing LIVE traffic flow');
  assert.doesNotMatch(keyed.loadingLabel, /queued/i);
});

test('the outage copy still wins while fetching', () => {
  const down = trafficFeedPresentation({
    liveMode: true,
    fetching: true,
    flowError: 'TomTom daily quota used up',
  });
  assert.equal(down.loadingLabel, 'SIMULATION — TomTom daily quota used up');
});

test('the global banner names the loading layer only; the OSM queue note stays on the traffic chip', () => {
  // Both chips used to print the same queue sentence, one above the other.
  const loading = { id: 'traffic', name: 'Traffic', enabled: true, stats: { loading: true, loadingLabel: osmWaitLabel(0, 9000) } };
  // The record stays free of the chip's SIMULATION copy; only the raw queue note (stats.waitLabel) rides along for the overlay.
  assert.equal(normalizeLayerLoading(loading).waitNote, '');
  const state = { ...createLoadingFeedbackState(), visible: true, phase: 'loading', startedAt: 0 };
  assert.equal(presentLoadingFeedback(state, aggregateLayerLoading([loading]), 9000).detail, 'Traffic');
});
