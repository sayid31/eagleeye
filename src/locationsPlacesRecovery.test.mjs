// searchAndFlyTo's Places-near-view recovery and its `resolvedBy`/`resolveReason`,
// driven with fake geocode and Places responses (no network).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as Cesium from 'cesium';
import { REJECTED_SEARCH, searchAndFlyTo } from './locations.js';

/** A viewer whose camera sits over `lat`/`lon`; flights are recorded. */
function viewerAt(lat, lon) {
  const flights = [];
  return {
    flights,
    scene: { globe: null, canvas: { clientWidth: 0, clientHeight: 0 } },
    camera: {
      positionCartographic: { longitude: Cesium.Math.toRadians(lon), latitude: Cesium.Math.toRadians(lat), height: 1200 },
      cancelFlight() {},
      flyTo(options) { flights.push(options); },
      flyToBoundingSphere(sphere, options) { flights.push({ sphere, ...options }); },
      lookAt() {},
      lookAtTransform() {},
    },
  };
}

/** Run a search with Google geocode `result` and Places `places` as the only upstream answers. */
async function search(viewer, query, { result, places = [] }, options = {}) {
  const hadWindow = Object.hasOwn(globalThis, 'window');
  const priorWindow = globalThis.window;
  const priorFetch = globalThis.fetch;
  const urls = [];
  globalThis.window = { __GEOCODE_PROVIDER__: 'google', __GOOGLE_MAPS_PROXY_AVAILABLE__: true, setTimeout, clearTimeout };
  globalThis.fetch = async (url) => {
    urls.push(String(url));
    if (String(url).startsWith('/api/google/text-search')) return { ok: true, json: async () => ({ places }) };
    return { ok: true, json: async () => (result ? { status: 'OK', results: [result] } : { status: 'ZERO_RESULTS', results: [] }) };
  };
  try {
    return { destination: await searchAndFlyTo(viewer, query, options), urls };
  } finally {
    globalThis.fetch = priorFetch;
    if (hadWindow) globalThis.window = priorWindow;
    else delete globalThis.window;
  }
}

const geocode = (address, lat, lng, types) => ({
  formatted_address: address,
  types,
  geometry: {
    location: { lat, lng },
    viewport: { southwest: { lat: lat - 0.05, lng: lng - 0.05 }, northeast: { lat: lat + 0.05, lng: lng + 0.05 } },
  },
});
const place = (name, latitude, longitude, types) => ({ id: name, name, latitude, longitude, types, viewport: null });

// test-only coordinates: Denpasar view centre, Singaraja town, the Austin and Washington capitols.
const DENPASAR = [-8.65, 115.2167];
const SINGARAJA = geocode('Singaraja, Buleleng Regency, Bali', -8.112, 115.088, ['locality', 'political']);

test('with the camera on Denpasar, "Singaraja" stays Singaraja: a same-named shop and street are rejected', async () => {
  const viewer = viewerAt(...DENPASAR);
  const { destination, urls } = await search(viewer, 'Singaraja', {
    result: SINGARAJA,
    places: [
      place('Toko Singaraja', -8.651, 115.217, ['store', 'point_of_interest', 'establishment']),
      place('Jalan Singaraja', -8.655, 115.21, ['route']),
    ],
  });
  assert.ok(urls.some((url) => url.startsWith('/api/google/text-search')), 'the recovery ran (geocode > 50 km away)');
  assert.equal(destination.resolvedBy, 'geocode');
  assert.equal(destination.resolveReason, 'places-recovery-rejected-type');
  assert.equal(destination.navigationMode, 'city-overview');
  assert.match(destination.label, /Singaraja/);
});

test('a "Capitol" geocoded to Washington is recovered to the Texas State Capitol in view', async () => {
  const viewer = viewerAt(30.2672, -97.7431);
  const { destination } = await search(viewer, 'the Capitol', {
    result: geocode('United States Capitol, Washington, DC', 38.8899, -77.0091, ['tourist_attraction', 'point_of_interest']),
    places: [place('Texas State Capitol', 30.2747, -97.7403, ['tourist_attraction', 'point_of_interest', 'establishment'])],
  });
  assert.equal(destination.resolvedBy, 'places-recovery');
  assert.equal(destination.resolveReason, 'places-recovery-accepted');
  assert.equal(destination.label, 'Texas State Capitol');
});

test('a geocode near the view skips the recovery and reports only the geocoder', async () => {
  const viewer = viewerAt(-8.12, 115.09);
  const { destination, urls } = await search(viewer, 'Singaraja', { result: SINGARAJA });
  assert.ok(!urls.some((url) => url.startsWith('/api/google/text-search')));
  assert.equal(destination.resolvedBy, 'geocode');
  assert.equal(destination.resolveReason, undefined);
});

test('acceptDestination can refuse the destination before any flight', async () => {
  const viewer = viewerAt(-8.12, 115.09);
  const seen = [];
  const { destination } = await search(viewer, 'Singaraja', { result: SINGARAJA }, {
    acceptDestination: (point) => { seen.push(point); return false; },
  });
  assert.equal(destination, REJECTED_SEARCH);
  // The point also carries the place's size (extentKm, viewport) for the voice agreement rule.
  assert.equal(seen.length, 1);
  assert.equal(seen[0].lat, -8.112);
  assert.equal(seen[0].lon, 115.088);
  assert.ok('extentKm' in seen[0] && 'viewport' in seen[0]);
  assert.equal(viewer.flights.length, 0);
});
