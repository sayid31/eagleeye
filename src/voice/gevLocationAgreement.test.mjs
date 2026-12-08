// The destination agreement rule scales with the place: a large place's centroid, as the
// voice model knows it, is far from the geocoder's anchor (Sulawesi 78 km, Papua 717 km),
// while a true namesake of a small place is not near at all. Real Nominatim fixtures.
//
// Run with: bun run test   (node --test)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { geocodeAgreesWithCoordinates } from './gevLocationIntent.js';
import { flyToRequestedLocation } from './gevActionsLocation.js';
import { planPlaceFraming } from '../placeFraming.js';
import { nominatimBoundingBoxToViewport } from '../geocodeProvider.js';

const PLACES = JSON.parse(fs.readFileSync(new URL('../__fixtures__/nominatimPlaces.json', import.meta.url), 'utf8'));

/** The point `searchAndFlyTo` hands `acceptDestination` for a fixture. */
function destinationPoint(key) {
  const hit = PLACES[key];
  const plan = planPlaceFraming(hit);
  return {
    lat: Number(hit.lat),
    lon: Number(hit.lon),
    extentKm: plan.extentM / 1000,
    viewport: plan.source === 'box' ? nominatimBoundingBoxToViewport(hit.boundingbox) : null,
  };
}

// test-only: rounded centroids the voice model knows for large places.
const MODEL_CENTROIDS = {
  sulawesi: { lat: -2.0, lon: 121.0 },
  kalimantan: { lat: 0.0, lon: 114.0 },
  sumatra: { lat: -0.5, lon: 101.5 },
  java: { lat: -7.5, lon: 110.0 },
  newZealand: { lat: -41.0, lon: 174.0 },
  japan: { lat: 36.0, lon: 138.0 },
  texas: { lat: 31.0, lon: -99.0 },
  aceh: { lat: 4.2, lon: 96.8 },
};

test('a large place is confirmed although the model centroid is far from the geocoder anchor', () => {
  for (const [key, centroid] of Object.entries(MODEL_CENTROIDS)) {
    assert.equal(geocodeAgreesWithCoordinates(centroid, destinationPoint(key)), true, key);
  }
});

test('a centroid inside the (padded) bounding box is confirmed even beyond a quarter of the extent', () => {
  const point = destinationPoint('indonesia');
  // test-only: Papua, ~2,000 km from the anchor, inside Indonesia's box.
  assert.equal(geocodeAgreesWithCoordinates({ lat: -4.0, lon: 138.0 }, { ...point, extentKm: 0 }), true);
  assert.equal(geocodeAgreesWithCoordinates({ lat: -4.0, lon: 138.0 }, { ...point, extentKm: 0, viewport: null }), false);
});

test('a true namesake of a small place is rejected', () => {
  // The model means Singaraja (-8.112, 115.088); the geocoder returned another town ~60 km away.
  const namesake = { lat: -8.65, lon: 115.2, extentKm: 25, viewport: null };
  assert.equal(geocodeAgreesWithCoordinates({ lat: -8.112, lon: 115.088 }, namesake), false);
  // A far-away result for a small place stays rejected whatever the model said.
  assert.equal(geocodeAgreesWithCoordinates({ lat: -8.112, lon: 115.088 }, destinationPoint('makassar')), false);
});

test('a large place does not confirm a point on another island', () => {
  // Model says Java (-7.5, 110) but the geocoder found Sulawesi: ~1,000 km apart, outside its box.
  assert.equal(geocodeAgreesWithCoordinates({ lat: -7.5, lon: 110.0 }, destinationPoint('sulawesi')), false);
});

test('the short 30 km radius still applies to a bare point', () => {
  const near = { lat: -8.1152, lon: 115.0944 };
  assert.equal(geocodeAgreesWithCoordinates({ lat: -8.112, lon: 115.088 }, near), true);
  assert.equal(geocodeAgreesWithCoordinates({ lat: -8.112, lon: 115.088 }, { lat: -8.65, lon: 115.2 }), false);
});

/** A fake `fly` whose geocoder asks `acceptDestination` about one fixture, like searchAndFlyTo. */
function fakeFly(key) {
  const calls = [];
  return {
    calls,
    fly: {
      flyToLandmark: (viewer, lat, lon, options) => { calls.push({ fn: 'landmark', lat, lon, options }); return { targetPosition: {} }; },
      searchAndFlyTo: async (viewer, query, options) => {
        calls.push({ fn: 'geocode', query, options });
        if (!options.acceptDestination(destinationPoint(key))) return { rejected: true };
        return { label: query, navigationMode: 'region-overview', rangeM: 1650000, resolvedBy: 'geocode' };
      },
    },
  };
}

test('voice overview of Sulawesi follows the geocode, not a 250 m fallback', async () => {
  const { calls, fly } = fakeFly('sulawesi');
  const result = await flyToRequestedLocation({}, {
    query: 'Sulawesi', latitude: -2.0, longitude: 121.0, viewMode: 'overview', rangeM: 1000, userRequestedRange: false,
  }, { fly });
  assert.deepEqual(calls.map((c) => c.fn), ['geocode']);
  assert.equal(result.resolvedBy, 'geocode');
  assert.equal(result.resolveReason, 'coordinates-confirmed-by-geocode');
  assert.equal(result.navigationMode, 'region-overview');
});

test('a rejected overview ask falls back to the coordinates at overview scale, never 250 m', async () => {
  const { calls, fly } = fakeFly('sulawesi');
  const result = await flyToRequestedLocation({}, {
    query: 'Sulawesi', latitude: -7.5, longitude: 110.0, viewMode: 'overview', rangeM: 1000, userRequestedRange: false,
  }, { fly });
  assert.deepEqual(calls.map((c) => c.fn), ['geocode', 'landmark']);
  assert.equal(result.resolvedBy, 'coordinates');
  assert.equal(result.resolveReason, 'geocode-disagreed');
  assert.ok(calls[1].options.range > 250, `range ${calls[1].options.range}`);
  assert.equal(calls[1].options.pitch, -90);
  assert.equal(result.navigationMode, 'overview-coordinate');
  const normal = fakeFly('sulawesi');
  const close = await flyToRequestedLocation({}, {
    query: 'Sulawesi', latitude: -7.5, longitude: 110.0, viewMode: null, rangeM: 1000, userRequestedRange: false,
  }, { fly: normal.fly });
  assert.equal(normal.calls[1].options.range, 250, 'a non-overview ask keeps the close coordinate flight');
  assert.equal(close.navigationMode, 'close-coordinate');
});
