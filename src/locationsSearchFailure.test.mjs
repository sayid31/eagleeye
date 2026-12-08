// searchAndFlyTo: "the search failed" (typed error) vs "nothing found" (null).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as Cesium from 'cesium';
import { searchAndFlyTo } from './locations.js';
import { isGeocodeUpstreamError } from './geocodeProvider.js';

function viewerAt(lat, lon) {
  return {
    scene: { globe: null, canvas: { clientWidth: 0, clientHeight: 0 } },
    camera: {
      positionCartographic: { longitude: Cesium.Math.toRadians(lon), latitude: Cesium.Math.toRadians(lat), height: 1200 },
      cancelFlight() {}, flyTo() {}, flyToBoundingSphere() {}, lookAt() {}, lookAtTransform() {},
    },
  };
}

/** Run a Nominatim search whose proxy answers `answer(url)`; no Places proxy exists. */
async function search(answer) {
  const priorFetch = globalThis.fetch;
  const hadWindow = Object.hasOwn(globalThis, 'window');
  globalThis.window = { setTimeout, clearTimeout };
  globalThis.fetch = async (url) => answer(String(url));
  try {
    return await searchAndFlyTo(viewerAt(-8.65, 115.2), 'Lombok', {});
  } finally {
    globalThis.fetch = priorFetch;
    if (!hadWindow) delete globalThis.window;
  }
}

test('an empty answer resolves to null ("Location not found")', async () => {
  assert.equal(await search(() => ({ ok: true, json: async () => [] })), null);
});

for (const status of [502, 429]) {
  test(`HTTP ${status} makes searchAndFlyTo throw the typed failure ("Search failed. Try again.")`, async () => {
    await assert.rejects(search(() => ({ ok: false, status, json: async () => ({}) })), isGeocodeUpstreamError);
  });
}

test('a network error makes searchAndFlyTo throw the typed failure', async () => {
  await assert.rejects(search(() => { throw new TypeError('fetch failed'); }), isGeocodeUpstreamError);
});
