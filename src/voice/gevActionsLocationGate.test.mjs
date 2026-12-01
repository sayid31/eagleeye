import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as Cesium from 'cesium';
import { CITY_POIS } from '../locations.js';
import { controlRadio, createGevActionRunner } from './gevActions.js';
import { presetCenter } from './gevLocationIntent.js';

// The preset gate shared by fly_to_location (and so select_nearest_aircraft,
// which delegates to it) and voice Radio's location anchor.

function minimalViewer(captured) {
  const position = Cesium.Cartesian3.fromDegrees(115.2, -8.6, 5000);
  return {
    trackedEntity: undefined,
    clock: { onTick: { addEventListener: () => () => {} } },
    scene: {
      canvas: { clientWidth: 1200, clientHeight: 800, addEventListener() {}, removeEventListener() {} },
      globe: { getHeight: () => 0 },
      tweens: [],
    },
    camera: {
      moveEnd: { addEventListener() {} },
      positionWC: position,
      positionCartographic: Cesium.Cartographic.fromCartesian(position),
      heading: 0,
      pitch: Cesium.Math.toRadians(-45),
      cancelFlight() {},
      lookAt() {},
      lookAtTransform() {},
      flyTo(options) { captured.push({ kind: 'flyTo', options }); },
      flyToBoundingSphere(sphere, options) { captured.push({ kind: 'sphere', sphere, options }); },
    },
  };
}

test('select_nearest_aircraft with a mismatched preset flies to the requested place, not the preset', async () => {
  globalThis.window = globalThis.window || { clearTimeout, setTimeout, requestIdleCallback: null };
  const captured = [];
  const viewer = minimalViewer(captured);
  const dataManager = {
    layers: new Map([['flights', { module: {} }]]),
    isEnabled: () => true,
    async setEnabled() { return true; },
    // Stop right after arrival so the result carries the location stage.
    async refreshLayer() { return false; },
    getAll: () => [{ id: 'flights', name: 'Live Flights', enabled: true }],
    getLayerStatsRaw: () => ({}),
    callLayerMethod: () => undefined,
  };
  const runner = createGevActionRunner({ viewer, styleManager: {}, dataManager });
  const pending = runner('select_nearest_aircraft', {
    layerId: 'flights',
    locationId: 'denpasar', // test-only: the preset the model forced for Singaraja
    locationQuery: 'Singaraja, Bali',
    latitude: -8.112,
    longitude: 115.088,
  });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(captured.length, 1, 'exactly one camera flight');
  assert.equal(captured[0].kind, 'sphere', 'coordinates fly through flyToLandmark');
  const target = Cesium.Cartographic.fromCartesian(captured[0].sphere.center);
  assert.ok(Math.abs(Cesium.Math.toDegrees(target.latitude) - -8.112) < 0.001);
  assert.ok(Math.abs(Cesium.Math.toDegrees(target.longitude) - 115.088) < 0.001);
  captured[0].options.complete();
  const result = await pending;
  assert.equal(result.stage, 'refresh');
  assert.equal(result.location.resolvedBy, 'coordinates');
  // This harness has no geocoder (fetch cannot reach a relative URL), so the
  // geocode-first attempt for "Singaraja" + coordinates falls back to the coordinates.
  assert.equal(result.location.resolveReason, 'geocode-failed');
  assert.notEqual(result.location.label, 'Denpasar');
});

function radioHarness() {
  const calls = [];
  const radio = {
    getUIState: () => ({ stationCount: 2, selected: null, filter: 'all', audioState: 'stopped', volume: 0.8 }),
    selectRequestedStation(criteria) {
      calls.push(criteria);
      return { id: 'station', name: 'Station' };
    },
  };
  const dataManager = {
    layers: new Map([['radio', { module: radio }]]),
    getLayerUIState: () => radio.getUIState(),
    callLayerMethod: (layerId, methodName, ...args) => radio[methodName]?.(...args),
    isEnabled: () => true,
  };
  return { calls, dataManager };
}

async function withFetch(fetchImpl, run) {
  const hadWindow = Object.hasOwn(globalThis, 'window');
  const priorWindow = globalThis.window;
  const priorFetch = globalThis.fetch;
  globalThis.window = {};
  globalThis.fetch = fetchImpl;
  try {
    return await run();
  } finally {
    globalThis.fetch = priorFetch;
    if (hadWindow) globalThis.window = priorWindow;
    else delete globalThis.window;
  }
}

test('voice Radio geocodes the named place when the preset ID disagrees with it', async () => {
  const urls = [];
  const { calls, dataManager } = radioHarness();
  const result = await withFetch(async (url) => {
    urls.push(String(url));
    return {
      ok: true,
      json: async () => [{
        lat: '-8.112', lon: '115.088', display_name: 'Singaraja, Bali', place_rank: 16, addresstype: 'town',
        boundingbox: ['-8.15', '-8.08', '115.05', '115.12'],
      }],
    };
  }, () => controlRadio({}, dataManager, {
    action: 'select', category: 'news', locationId: 'denpasar', locationQuery: 'Singaraja',
  }));
  assert.equal(result.ok, true);
  assert.equal(urls.length, 1, 'the query must be geocoded');
  assert.ok(Math.abs(calls[0].anchor.lat - -8.112) < 0.001, 'anchor is Singaraja, not Denpasar');
});

test('voice Radio keeps the preset anchor when the query names that city', async () => {
  const urls = [];
  const { calls, dataManager } = radioHarness();
  const result = await withFetch(async (url) => { urls.push(String(url)); throw new Error('no network in this test'); },
    () => controlRadio({}, dataManager, { action: 'select', category: 'news', locationId: 'austin', locationQuery: 'Austin' }));
  assert.equal(result.ok, true);
  assert.equal(urls.length, 0, 'a matching preset needs no geocode');
  const center = presetCenter(CITY_POIS.austin);
  assert.ok(Math.abs(calls[0].anchor.lat - center.lat) < 1e-9);
});
