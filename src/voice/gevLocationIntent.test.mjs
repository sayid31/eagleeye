import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CITY_POIS } from '../locations.js';
import { normalizeLocationId } from './gevActionsNormalize.js';
import { PLACES_RECOVERY_REASONS } from '../geocodePlacesRecovery.js';
import {
  COORDINATE_AGREEMENT_RADIUS_KM,
  COORDINATE_QUERY_REASONS,
  LOCATION_INTENT_BRANCHES,
  LOCATION_INTENT_REASONS,
  PRESET_AGREEMENT_RADIUS_KM,
  coordinateQueryOutcome,
  distanceKm,
  geocodeAgreesWithCoordinates,
  shouldGeocodeCoordinateQuery,
  presetCenter,
  requestCoordinates,
  resolveLocationIntent,
} from './gevLocationIntent.js';
import { ACTION_TABLE } from '../log/actionPolicyTable.js';

const deps = { presets: CITY_POIS, normalizeId: normalizeLocationId };
const resolve = (args) => resolveLocationIntent(args, deps);

// test-only: the exact arguments the model sent in the logged Buleleng/Singaraja calls.
const SINGARAJA = {
  locationId: 'denpasar', query: 'Singaraja, Buleleng, Bali', latitude: -8.112, longitude: 115.088,
  viewMode: 'overview', rangeM: 1000, waitForArrival: true,
};
const BULELENG = { ...SINGARAJA, query: 'Buleleng, Bali, Indonesia', latitude: -8.1612, longitude: 115.1031 };

test('a preset ID never overrides a different requested place (the Singaraja → Denpasar bug)', () => {
  for (const args of [SINGARAJA, BULELENG]) {
    const intent = resolve(args);
    assert.equal(intent.branch, 'coordinates', `${args.query} must use its own coordinates`);
    assert.equal(intent.reason, 'preset-mismatch');
    assert.equal(intent.ignoredLocationId, 'denpasar');
    assert.equal(intent.locationId, undefined);
    assert.deepEqual(intent.coordinates, { lat: args.latitude, lon: args.longitude });
  }
  // Without coordinates the same request geocodes the query instead.
  const noCoords = resolve({ ...SINGARAJA, latitude: null, longitude: null });
  assert.equal(noCoords.branch, 'query');
  assert.equal(noCoords.query, 'Singaraja, Buleleng, Bali');
  assert.equal(noCoords.reason, 'preset-mismatch');
});

test('Singaraja sits well outside the 30 km agreement radius of Denpasar', () => {
  const km = distanceKm({ lat: SINGARAJA.latitude, lon: SINGARAJA.longitude }, presetCenter(CITY_POIS.denpasar));
  assert.ok(km > PRESET_AGREEMENT_RADIUS_KM * 1.5, `expected a clear miss, got ${km.toFixed(1)} km`);
});

test('a query that names the preset keeps the preset', () => {
  assert.deepEqual(
    pick(resolve({ locationId: 'surabaya', query: 'Surabaya' })),
    { branch: 'preset', locationId: 'surabaya', reason: 'query-matches-preset' },
  );
  // First comma segment counts when it agrees with the given ID.
  assert.equal(resolve({ locationId: 'surabaya', query: 'Surabaya, Indonesia' }).branch, 'preset');
  // Aliases go through the shared alias table.
  assert.deepEqual(
    pick(resolve({ locationId: 'nyc', query: 'New York' })),
    { branch: 'preset', locationId: 'nyc', reason: 'query-matches-preset' },
  );
  assert.equal(resolve({ locationId: 'denpasar', query: 'Denpasar' }).locationId, 'denpasar');
  // A preset query with matching city-centre coordinates agrees too.
  const c = presetCenter(CITY_POIS.surabaya);
  assert.equal(resolve({ locationId: 'surabaya', query: 'Surabaya', latitude: c.lat, longitude: c.lon }).branch, 'preset');
});

test('a query alone resolves to a preset only on a whole-query match', () => {
  assert.deepEqual(
    pick(resolve({ query: 'Washington DC' })),
    { branch: 'preset', locationId: 'dc', reason: 'query-names-preset' },
  );
  assert.equal(resolve({ query: 'Austin, Texas' }).branch, 'query', 'unchanged: comma queries still geocode');
  // A query that names a different preset than the given ID wins over the ID.
  const intent = resolve({ locationId: 'jakarta', query: 'Surabaya' });
  assert.equal(intent.locationId, 'surabaya');
  assert.equal(intent.ignoredLocationId, 'jakarta');
});

test('a preset ID with no query and no coordinates is used as is', () => {
  assert.deepEqual(
    pick(resolve({ locationId: 'jakarta', query: null, latitude: null, longitude: null })),
    { branch: 'preset', locationId: 'jakarta', reason: 'preset-only' },
  );
});

test('coordinates near the preset agree only when there is no conflicting query', () => {
  const c = presetCenter(CITY_POIS.jakarta);
  const fiveKmNorth = { latitude: c.lat + 0.045, longitude: c.lon };
  assert.ok(Math.abs(distanceKm({ lat: fiveKmNorth.latitude, lon: fiveKmNorth.longitude }, c) - 5) < 0.2);
  assert.deepEqual(
    pick(resolve({ locationId: 'jakarta', ...fiveKmNorth })),
    { branch: 'preset', locationId: 'jakarta', reason: 'coordinates-near-preset' },
  );
  const mismatch = resolve({ locationId: 'jakarta', query: 'Kota Tua', ...fiveKmNorth });
  assert.equal(mismatch.branch, 'coordinates');
  assert.equal(mismatch.reason, 'preset-mismatch');
  // Far coordinates veto the preset even with no query.
  const bandung = presetCenter(CITY_POIS.bandung);
  assert.equal(resolve({ locationId: 'jakarta', latitude: bandung.lat, longitude: bandung.lon }).branch, 'coordinates');
});

test('foreign neighbours of a preset are not the preset', () => {
  // Oakland is ~15 km from the SF centre — inside the radius — but the query disagrees.
  const oakland = resolve({ locationId: 'sf', query: 'Oakland', latitude: 37.8044, longitude: -122.2712 });
  assert.equal(oakland.branch, 'coordinates');
  assert.equal(oakland.ignoredLocationId, 'sf');
  const yokohama = resolve({ locationId: 'tokyo', query: 'Yokohama' });
  assert.equal(yokohama.branch, 'query');
  assert.equal(yokohama.query, 'Yokohama');
  assert.equal(resolve({ locationId: 'paris', query: 'Versailles' }).branch, 'query');
});

test('null and junk coordinates are absent, never 0°, 0°', () => {
  assert.equal(requestCoordinates({ latitude: null, longitude: null }), null);
  assert.equal(requestCoordinates({ latitude: '', longitude: 10 }), null);
  assert.equal(requestCoordinates({ latitude: 95, longitude: 10 }), null);
  assert.deepEqual(requestCoordinates({ latitude: 0, longitude: 0 }), { lat: 0, lon: 0 });
  assert.deepEqual(pick(resolve({})), { branch: 'none', locationId: undefined, reason: 'missing-target' });
  assert.equal(resolve({ locationId: 'atlantis', query: 'Atlantis' }).branch, 'query', 'an unknown ID is ignored');
});

test('every branch/reason the handler can log is allowlisted as an enum', () => {
  const result = ACTION_TABLE['voice.fly_to_location'].result;
  assert.deepEqual(result.resolvedBy.v, ['preset', 'coordinates', 'poi', 'geocode', 'places-recovery']);
  const loggable = [
    ...LOCATION_INTENT_REASONS.filter((r) => r !== 'missing-target'),
    ...COORDINATE_QUERY_REASONS,
    ...PLACES_RECOVERY_REASONS,
  ];
  for (const reason of loggable) {
    assert.ok(result.resolveReason.v.includes(reason), `${reason} must be loggable`);
  }
  assert.deepEqual(LOCATION_INTENT_BRANCHES, ['preset', 'coordinates', 'query', 'none']);
  assert.equal(result.rangeIgnored.t, 'bool');
  assert.equal(ACTION_TABLE['voice.fly_to_location'].args.userRequestedRange.t, 'bool');
});

test('shouldGeocodeCoordinateQuery: a named place with coordinates geocodes first unless close or ranged', () => {
  const intent = resolve(SINGARAJA);
  assert.equal(shouldGeocodeCoordinateQuery(intent, { viewMode: 'overview', rangeM: null }), true);
  assert.equal(shouldGeocodeCoordinateQuery(intent, { viewMode: null, rangeM: null }), true);
  assert.equal(shouldGeocodeCoordinateQuery(intent, { viewMode: 'close', rangeM: null }), false);
  assert.equal(shouldGeocodeCoordinateQuery(intent, { viewMode: null, rangeM: 3000 }), false);
  const coordinatesOnly = resolve({ latitude: -8.112, longitude: 115.088 });
  assert.equal(coordinatesOnly.branch, 'coordinates');
  assert.equal(shouldGeocodeCoordinateQuery(coordinatesOnly, {}), false);
  assert.equal(shouldGeocodeCoordinateQuery(resolve({ query: 'Singaraja' }), {}), false, 'only the coordinates branch');
});

test('geocodeAgreesWithCoordinates uses the 30 km agreement radius', () => {
  const model = { lat: -8.112, lon: 115.088 };
  assert.equal(COORDINATE_AGREEMENT_RADIUS_KM, 30);
  assert.equal(geocodeAgreesWithCoordinates(model, { lat: -8.1152, lon: 115.0944 }), true);
  assert.equal(geocodeAgreesWithCoordinates(model, { lat: -8.65, lon: 115.2 }), false, '~60 km away');
  assert.equal(geocodeAgreesWithCoordinates(model, { lat: NaN, lon: 115 }), false);
});

test('coordinateQueryOutcome names why the geocode was or was not used', () => {
  assert.deepEqual(coordinateQueryOutcome({ label: 'Singaraja' }), { useGeocode: true, reason: 'coordinates-confirmed-by-geocode' });
  assert.deepEqual(coordinateQueryOutcome({ rejected: true }), { useGeocode: false, reason: 'geocode-disagreed' });
  assert.deepEqual(coordinateQueryOutcome(null), { useGeocode: false, reason: 'geocode-failed' });
});

function pick({ branch, locationId, reason }) {
  return { branch, locationId, reason };
}
