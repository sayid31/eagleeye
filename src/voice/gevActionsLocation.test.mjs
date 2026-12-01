import { test } from 'node:test';
import assert from 'node:assert/strict';
import { flyToRequestedLocation, resolveRequestedRange } from './gevActionsLocation.js';

/** Fake camera functions: record which one ran and with what target. */
function fakeFly() {
  const calls = [];
  return {
    calls,
    fly: {
      flyToPresetLocation: (viewer, id, options) => {
        calls.push({ fn: 'preset', id, options });
        return { navigationMode: 'city-overview', ...(options.range ? { range: options.range } : {}) };
      },
      flyToLandmark: (viewer, lat, lon, options) => {
        calls.push({ fn: 'landmark', lat, lon, options });
        return { targetPosition: {} };
      },
      flyToPOI: (viewer, cityId, index, options) => {
        calls.push({ fn: 'poi', cityId, index, options });
        return { range: 600 };
      },
      searchAndFlyTo: async (viewer, query, options) => {
        calls.push({ fn: 'geocode', query, options });
        return { label: query, navigationMode: 'geocode-viewport', rangeM: 42000 };
      },
    },
  };
}

const viewer = {};
// test-only: the logged Singaraja call, with every argument filled by the model.
const SINGARAJA = {
  locationId: 'denpasar', query: 'Singaraja, Buleleng, Bali', latitude: -8.112, longitude: 115.088,
  viewMode: 'overview', rangeM: 1000, waitForArrival: false,
};

test('the logged Singaraja request flies to Singaraja, not the Denpasar preset', async () => {
  const { calls, fly } = fakeFly();
  const result = await flyToRequestedLocation(viewer, SINGARAJA, { fly });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].fn, 'landmark');
  assert.equal(calls[0].lat, -8.112);
  assert.equal(calls[0].lon, 115.088);
  assert.equal(calls[0].options.range, 250, 'the filler 1000 m is ignored; automatic close framing applies');
  assert.equal(result.ok, true);
  assert.notEqual(result.label, 'Denpasar');
  assert.equal(result.resolvedBy, 'coordinates');
  assert.equal(result.resolveReason, 'preset-mismatch');
  assert.equal(result.rangeIgnored, true);
  assert.equal(result.locationId, undefined);
});

test('without coordinates the mismatched request geocodes the query', async () => {
  const { calls, fly } = fakeFly();
  const result = await flyToRequestedLocation(viewer, { ...SINGARAJA, latitude: null, longitude: null }, { fly });
  assert.deepEqual(calls.map((c) => [c.fn, c.query]), [['geocode', 'Singaraja, Buleleng, Bali']]);
  assert.equal(calls[0].options.range, undefined, 'no range override reaches the geocoder');
  assert.equal(calls[0].options.viewMode, 'overview');
  assert.equal(result.resolvedBy, 'geocode');
});

test('a matching preset keeps the city overview and drops a filler range', async () => {
  const { calls, fly } = fakeFly();
  const result = await flyToRequestedLocation(viewer, {
    locationId: 'surabaya', query: 'Surabaya', latitude: null, longitude: null,
    viewMode: null, rangeM: 1000, userRequestedRange: false, waitForArrival: null,
  }, { fly });
  assert.equal(calls[0].fn, 'preset');
  assert.equal(calls[0].id, 'surabaya');
  assert.equal(calls[0].options.viewMode, 'overview');
  assert.equal(calls[0].options.range, undefined);
  assert.equal(result.resolvedBy, 'preset');
  assert.equal(result.resolveReason, 'query-matches-preset');
  assert.equal(result.navigationMode, 'city-overview');
});

test('a foreign neighbour (Yokohama + tokyo) geocodes instead of flying to Tokyo', async () => {
  const { calls, fly } = fakeFly();
  await flyToRequestedLocation(viewer, { locationId: 'tokyo', query: 'Yokohama' }, { fly });
  assert.deepEqual(calls.map((c) => c.fn), ['geocode']);
  assert.equal(calls[0].query, 'Yokohama');
});

test('a preset-only request still uses the preset', async () => {
  const { calls, fly } = fakeFly();
  const result = await flyToRequestedLocation(viewer, { locationId: 'jakarta' }, { fly });
  assert.equal(calls[0].fn, 'preset');
  assert.equal(calls[0].id, 'jakarta');
  assert.equal(result.resolveReason, 'preset-only');
});

test('rangeM applies only with userRequestedRange and never with overview', async () => {
  const flagged = fakeFly();
  const close = await flyToRequestedLocation(viewer, {
    latitude: 30.27, longitude: -97.74, rangeM: 5000, userRequestedRange: true,
  }, { fly: flagged.fly });
  assert.equal(flagged.calls[0].options.range, 5000);
  assert.equal(close.navigationMode, 'explicit-range');
  assert.equal(close.rangeIgnored, undefined);

  const city = fakeFly();
  const cityRange = await flyToRequestedLocation(viewer, {
    locationId: 'jakarta', rangeM: 50000, userRequestedRange: true,
  }, { fly: city.fly });
  assert.equal(city.calls[0].options.range, 50000, 'an explicit distance to a city is honored');
  assert.equal(cityRange.navigationMode, 'explicit-range');

  const overview = fakeFly();
  await flyToRequestedLocation(viewer, {
    locationId: 'jakarta', viewMode: 'overview', rangeM: 50000, userRequestedRange: true,
  }, { fly: overview.fly });
  assert.equal(overview.calls[0].options.range, undefined, 'overview framing contradicts a fixed range');
  assert.equal(overview.calls[0].options.viewMode, 'overview');
});

test('resolveRequestedRange reads null as absent and needs the explicit flag', () => {
  assert.deepEqual(resolveRequestedRange({ rangeM: null, userRequestedRange: true }), { rangeM: null, ignored: false });
  assert.deepEqual(resolveRequestedRange({ rangeM: 1000 }), { rangeM: null, ignored: true });
  assert.deepEqual(resolveRequestedRange({ rangeM: 1000, userRequestedRange: 'true' }), { rangeM: null, ignored: true });
  assert.deepEqual(resolveRequestedRange({ rangeM: 1000, userRequestedRange: true, viewMode: 'overview' }), { rangeM: null, ignored: true });
  assert.deepEqual(resolveRequestedRange({ rangeM: 1000, userRequestedRange: true, viewMode: 'close' }), { rangeM: 1000, ignored: false });
  assert.deepEqual(resolveRequestedRange({ rangeM: 5, userRequestedRange: true }), { rangeM: 100, ignored: false });
});

test('an empty request still fails loudly', async () => {
  const { calls, fly } = fakeFly();
  await assert.rejects(
    flyToRequestedLocation(viewer, { locationId: null, query: null, latitude: null, longitude: null }, { fly }),
    /needs a locationId, query, or latitude\/longitude/,
  );
  assert.equal(calls.length, 0);
});
