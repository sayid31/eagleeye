// searchAndFlyTo centres a country / province / island flight on its capital or main city and
// keeps the framing altitude, pitch and heading. Real Nominatim fixtures, stub viewer.
//
// Run with: node --test src/locations.capitalCentring.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as Cesium from 'cesium';
import { searchAndFlyTo } from './locations.js';

const PLACES = JSON.parse(fs.readFileSync(new URL('./__fixtures__/nominatimPlaces.json', import.meta.url), 'utf8'));

function stubViewer() {
  const flights = [];
  return {
    flights,
    scene: { globe: { getHeight: () => undefined }, canvas: { clientWidth: 0, clientHeight: 0 } },
    camera: {
      positionCartographic: { longitude: 0, latitude: 0, height: 1200 },
      cancelFlight() {},
      flyTo() {},
      flyToBoundingSphere(sphere, options) { flights.push({ sphere, ...options }); },
      lookAt() {},
      lookAtTransform() {},
    },
  };
}

/** Search one fixture; `named` adds Nominatim's `name` (the fixtures carry only the query). */
async function search(key, { named }) {
  const priorFetch = globalThis.fetch;
  const priorWindow = globalThis.window;
  const hit = named ? { ...PLACES[key], name: PLACES[key].query } : PLACES[key];
  globalThis.window = {};
  globalThis.fetch = async (url) => (String(url).startsWith('/api/nominatim/search')
    ? { ok: true, json: async () => [hit] }
    : { ok: false, status: 404, json: async () => ({}) });
  try {
    const viewer = stubViewer();
    const destination = await searchAndFlyTo(viewer, PLACES[key].query, {});
    const target = Cesium.Cartographic.fromCartesian(viewer.flights[0].sphere.center);
    return {
      destination,
      flight: viewer.flights[0],
      lat: Cesium.Math.toDegrees(target.latitude),
      lon: Cesium.Math.toDegrees(target.longitude),
    };
  } finally {
    globalThis.fetch = priorFetch;
    globalThis.window = priorWindow;
  }
}

test('Sulawesi Selatan flies to Makassar at the altitude the box gives', async () => {
  const plain = await search('sulawesiSelatan', { named: false });
  const capital = await search('sulawesiSelatan', { named: true });
  assert.ok(Math.abs(capital.lat - -5.138) < 0.01 && Math.abs(capital.lon - 119.43) < 0.01, `${capital.lat}, ${capital.lon}`);
  assert.ok(Math.abs(plain.lon - 119.31) < 0.1 && Math.abs(plain.lat - -4.93) < 0.2, 'without a name the box centre is kept');
  assert.equal(capital.flight.offset.range, plain.flight.offset.range, 'altitude unchanged');
  assert.equal(capital.flight.offset.pitch, plain.flight.offset.pitch);
  assert.equal(capital.flight.offset.heading, plain.flight.offset.heading);
  assert.equal(capital.destination.rangeM, plain.destination.rangeM);
  assert.equal(capital.destination.resolveReason, 'centred-on-capital');
  assert.notEqual(plain.destination.resolveReason, 'centred-on-capital');
});

test('a country and an island centre on their city; altitude equals the uncentred flight', async () => {
  for (const [key, lat, lon] of [['newZealand', -41.29, 174.78], ['sulawesi', -5.14, 119.43], ['indonesia', -6.17, 106.83]]) {
    const plain = await search(key, { named: false });
    const capital = await search(key, { named: true });
    assert.ok(Math.abs(capital.lat - lat) < 0.05 && Math.abs(capital.lon - lon) < 0.05, `${key}: ${capital.lat}, ${capital.lon}`);
    assert.equal(capital.flight.offset.range, plain.flight.offset.range, `${key} altitude`);
    assert.equal(capital.flight.offset.pitch, plain.flight.offset.pitch, `${key} pitch`);
  }
});

test('a city, a lake and an uncovered province keep today\'s centre and reason', async () => {
  for (const key of ['makassar', 'danauToba', 'texas']) {
    const plain = await search(key, { named: false });
    const named = await search(key, { named: true });
    assert.equal(named.lat, plain.lat, key);
    assert.equal(named.lon, plain.lon, key);
    assert.equal(named.destination.resolveReason, plain.destination.resolveReason, key);
    assert.notEqual(named.destination.resolveReason, 'centred-on-capital', key);
  }
});
