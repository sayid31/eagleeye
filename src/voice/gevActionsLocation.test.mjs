import { test } from 'node:test';
import assert from 'node:assert/strict';
import { flyToRequestedLocation, resolveRequestedRange } from './gevActionsLocation.js';
import { PREMIUM_SEARCH_REASON, PremiumRequiredError } from '../geocodePremium.js';

/**
 * Fake camera functions: record which one ran and with what target. The fake
 * geocoder resolves to `point` (checked against `acceptDestination` like the real
 * one), returns null for `geocode: 'none'`, throws for `geocode: 'throw'`.
 */
function fakeFly({ point = null, geocode = 'ok', mode = 'city-overview' } = {}) {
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
        if (geocode === 'throw') throw new Error('test-only: geocoder unreachable');
        if (geocode === 'none') return null;
        if (point && typeof options.acceptDestination === 'function' && !options.acceptDestination(point)) {
          return { rejected: true };
        }
        return { label: query, navigationMode: mode, rangeM: mode === 'precise-place' ? 250 : null, resolvedBy: 'geocode' };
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

// test-only: Singaraja town centre as a geocoder would return it (~1 km from the model's point).
const SINGARAJA_GEOCODE = { lat: -8.1152, lon: 115.0944 };
// test-only: a namesake ~60 km away (south of the island) — disagrees with the model.
const FAR_GEOCODE = { lat: -8.65, lon: 115.2 };

test('the logged Singaraja request frames the whole town through the geocoder, not the Denpasar preset', async () => {
  const { calls, fly } = fakeFly({ point: SINGARAJA_GEOCODE });
  const result = await flyToRequestedLocation(viewer, SINGARAJA, { fly });
  assert.deepEqual(calls.map((c) => c.fn), ['geocode']);
  assert.equal(calls[0].query, 'Singaraja, Buleleng, Bali');
  assert.equal(calls[0].options.range, undefined, 'the filler 1000 m is ignored');
  assert.equal(calls[0].options.viewMode, 'overview');
  assert.equal(result.ok, true);
  assert.equal(result.navigationMode, 'city-overview', 'a town is framed by its viewport, not a 250 m close-up');
  assert.notEqual(result.label, 'Denpasar');
  assert.equal(result.resolvedBy, 'geocode');
  assert.equal(result.resolveReason, 'coordinates-confirmed-by-geocode');
  assert.equal(result.rangeIgnored, true);
  assert.equal(result.locationId, undefined);
});

test('a geocode more than 30 km from the model coordinates falls back to the coordinates', async () => {
  const { calls, fly } = fakeFly({ point: FAR_GEOCODE });
  const result = await flyToRequestedLocation(viewer, SINGARAJA, { fly });
  assert.deepEqual(calls.map((c) => c.fn), ['geocode', 'landmark']);
  assert.equal(calls[1].lat, -8.112);
  assert.equal(calls[1].lon, 115.088);
  // SINGARAJA asks for an overview: the unconfirmed coordinates are never a 250 m close-up.
  assert.equal(calls[1].options.range, 50000);
  assert.equal(calls[1].options.pitch, -90);
  assert.equal(result.navigationMode, 'overview-coordinate');
  assert.equal(result.resolvedBy, 'coordinates');
  assert.equal(result.resolveReason, 'geocode-disagreed');
});

test('a failed or unreachable geocoder falls back to the coordinates', async () => {
  for (const [geocode, label] of [['none', 'no result'], ['throw', 'thrown error']]) {
    const { calls, fly } = fakeFly({ geocode });
    const result = await flyToRequestedLocation(viewer, SINGARAJA, { fly });
    assert.deepEqual(calls.map((c) => c.fn), ['geocode', 'landmark'], label);
    assert.equal(result.ok, true, label);
    assert.equal(result.resolvedBy, 'coordinates', label);
    assert.equal(result.resolveReason, 'geocode-failed', label);
  }
});

test('a landmark query with coordinates still flies close through the geocoder', async () => {
  const { calls, fly } = fakeFly({ point: { lat: -8.6705, lon: 115.2126 }, mode: 'precise-place' });
  const result = await flyToRequestedLocation(viewer, {
    query: 'Bajra Sandhi Monument', latitude: -8.672, longitude: 115.2338, viewMode: null,
  }, { fly });
  assert.deepEqual(calls.map((c) => c.fn), ['geocode']);
  assert.equal(calls[0].options.forceClose, false);
  assert.equal(result.navigationMode, 'precise-place');
  assert.equal(result.rangeM, 250);
  assert.equal(result.resolveReason, 'coordinates-confirmed-by-geocode');
});

test('coordinates alone, a close view or an honored range keep the coordinate flight', async () => {
  const cases = [
    [{ latitude: -8.112, longitude: 115.088 }, 'coordinates'],
    [{ ...SINGARAJA, viewMode: 'close' }, 'preset-mismatch'],
    [{ ...SINGARAJA, viewMode: null, rangeM: 3000, userRequestedRange: true }, 'preset-mismatch'],
  ];
  for (const [args, reason] of cases) {
    const { calls, fly } = fakeFly({ point: SINGARAJA_GEOCODE });
    const result = await flyToRequestedLocation(viewer, args, { fly });
    assert.deepEqual(calls.map((c) => c.fn), ['landmark']);
    assert.equal(result.resolvedBy, 'coordinates');
    assert.equal(result.resolveReason, reason);
  }
});

test('a Places recovery decision reaches the voice result', async () => {
  const { fly } = fakeFly();
  fly.searchAndFlyTo = async (v, query) => ({
    label: 'Texas State Capitol', navigationMode: 'precise-place', rangeM: 250,
    resolvedBy: 'places-recovery', resolveReason: 'places-recovery-accepted',
  });
  const recovered = await flyToRequestedLocation(viewer, { query: 'the Capitol' }, { fly });
  assert.equal(recovered.resolvedBy, 'places-recovery');
  assert.equal(recovered.resolveReason, 'places-recovery-accepted');

  fly.searchAndFlyTo = async () => ({ label: 'Singaraja', navigationMode: 'city-overview', resolvedBy: 'geocode', resolveReason: 'places-recovery-rejected-type' });
  const kept = await flyToRequestedLocation(viewer, { query: 'Singaraja' }, { fly });
  assert.equal(kept.resolvedBy, 'geocode');
  assert.equal(kept.resolveReason, 'places-recovery-rejected-type');
});

test('a curated POI name resolves by poi', async () => {
  const { calls, fly } = fakeFly();
  const result = await flyToRequestedLocation(viewer, { query: 'Texas State Capitol' }, { fly });
  assert.equal(calls[0].fn, 'poi');
  assert.equal(result.resolvedBy, 'poi');
  assert.equal(result.resolveReason, 'place-query');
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

test('search refused for lack of Premium: honest ok:false reply with the reason; presets and POIs still fly', async () => {
  const { fly, calls } = fakeFly();
  fly.searchAndFlyTo = async () => { throw new PremiumRequiredError(); };
  const denied = await flyToRequestedLocation(viewer, { query: 'Singaraja, Buleleng, Bali' }, { fly });
  assert.equal(denied.ok, false);
  assert.equal(denied.error, PREMIUM_SEARCH_REASON);
  assert.equal(denied.resolveReason, 'premium-required');
  assert.equal('label' in denied, false, 'no success label is reported');
  const preset = await flyToRequestedLocation(viewer, { locationId: 'austin' }, { fly });
  assert.equal(preset.ok, true);
  assert.equal(calls.at(-1).fn, 'preset');
  const poi = await flyToRequestedLocation(viewer, { query: 'Golden Gate Bridge' }, { fly });
  assert.equal(poi.ok, true);
  assert.equal(calls.at(-1).fn, 'poi');
});
