// src/geocodeProvider.test.mjs — forward-geocode provider switch (2026-09).
//
// Google Maps Geocoding requires a billing-enabled Cloud project; Nominatim
// needs no key. Covers: the Nominatim default path, the explicit
// GEOCODE_PROVIDER=google reversion path (proves the switch-back still
// works), and the pure taxonomy/bounding-box adapters in isolation.
//
// Run with: bun run test   (node --test)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PremiumRequiredError, isPremiumRequiredError } from './geocodePremium.js';
import {
  activeGeocodeProvider,
  forwardGeocode,
  isGeocodeUpstreamError,
  nominatimTypesToGoogle,
  nominatimBoundingBoxToViewport,
} from './geocodeProvider.js';

/** Stub window/fetch for one call, restoring both afterward. */
async function withStub(windowOverrides, fetchImpl, fn) {
  const hadWindow = Object.hasOwn(globalThis, 'window');
  const priorWindow = globalThis.window;
  const priorFetch = globalThis.fetch;
  globalThis.window = windowOverrides;
  globalThis.fetch = fetchImpl;
  try {
    return await fn();
  } finally {
    globalThis.fetch = priorFetch;
    if (hadWindow) globalThis.window = priorWindow;
    else delete globalThis.window;
  }
}

test('nominatimTypesToGoogle: rank/addresstype map to the Google vocabulary geocodeNavigationMode expects', () => {
  assert.deepEqual(nominatimTypesToGoogle({ place_rank: 4, addresstype: 'country' }), ['country']);
  assert.deepEqual(nominatimTypesToGoogle({ addresstype: 'country' }), ['country']);
  assert.deepEqual(nominatimTypesToGoogle({ place_rank: 8 }), ['administrative_area_level_1']);
  assert.deepEqual(nominatimTypesToGoogle({ place_rank: 11 }), ['administrative_area_level_2']);
  assert.deepEqual(nominatimTypesToGoogle({ place_rank: 16 }), ['locality']);
  assert.deepEqual(nominatimTypesToGoogle({ addresstype: 'city' }), ['locality']);
  assert.deepEqual(nominatimTypesToGoogle({ place_rank: 20 }), ['neighborhood']);
  assert.deepEqual(nominatimTypesToGoogle({ addresstype: 'suburb' }), ['neighborhood']);
  assert.deepEqual(nominatimTypesToGoogle({ class: 'highway' }), ['route']);
  assert.deepEqual(nominatimTypesToGoogle({ class: 'leisure' }), ['park']);
  assert.deepEqual(nominatimTypesToGoogle({ class: 'natural' }), ['park']);
  assert.deepEqual(nominatimTypesToGoogle({ addresstype: 'airport' }), ['park']);
  assert.deepEqual(nominatimTypesToGoogle({ place_rank: 30, class: 'shop' }), []);
  assert.deepEqual(nominatimTypesToGoogle({}), []);
});

test('nominatimTypesToGoogle reads jsonv2 `category`: islands, seas, peaks and lakes are not neighbourhoods', () => {
  const cases = [
    [{ category: 'place', type: 'island', addresstype: 'island', place_rank: 17 }, ['administrative_area_level_1']],
    [{ category: 'place', type: 'archipelago', addresstype: 'archipelago', place_rank: 19 }, ['administrative_area_level_1']],
    [{ category: 'place', type: 'sea', addresstype: 'sea', place_rank: 0 }, ['administrative_area_level_1']],
    [{ category: 'place', type: 'continent', addresstype: 'continent', place_rank: 2 }, ['country']],
    [{ category: 'natural', type: 'peak', addresstype: 'peak', place_rank: 18 }, ['park']],
    [{ category: 'water', type: 'lake', addresstype: 'lake', place_rank: 20 }, ['park']],
    [{ category: 'natural', type: 'mountain_range', addresstype: 'region', place_rank: 18 }, ['park']],
    [{ category: 'boundary', type: 'administrative', addresstype: 'state', place_rank: 8 }, ['administrative_area_level_1']],
    [{ category: 'boundary', type: 'administrative', addresstype: 'city', place_rank: 16 }, ['locality']],
    [{ category: 'place', type: 'suburb', addresstype: 'suburb', place_rank: 19 }, ['neighborhood']],
    [{ category: 'highway', type: 'residential', addresstype: 'residential', place_rank: 26 }, ['route']],
    [{ category: 'leisure', type: 'park', addresstype: 'park', place_rank: 24 }, ['park']],
    [{ category: 'man_made', type: 'tower', addresstype: 'man_made', place_rank: 30 }, []],
  ];
  for (const [hit, expected] of cases) {
    assert.deepEqual(nominatimTypesToGoogle(hit), expected, `${hit.category}/${hit.type}`);
  }
});

test('nominatimBoundingBoxToViewport: [min_lat,max_lat,min_lon,max_lon] strings become {southwest,northeast}', () => {
  const viewport = nominatimBoundingBoxToViewport(['30.10', '30.50', '-97.95', '-97.55']);
  assert.deepEqual(viewport, {
    southwest: { lat: 30.10, lng: -97.95 },
    northeast: { lat: 30.50, lng: -97.55 },
  });
  assert.equal(nominatimBoundingBoxToViewport(null), null);
  assert.equal(nominatimBoundingBoxToViewport(['a', 'b', 'c']), null);
  assert.equal(nominatimBoundingBoxToViewport(['not', 'a', 'number', 'here']), null);
});

test('forwardGeocode defaults to Nominatim (no GEOCODE_PROVIDER set, no API key needed)', async () => {
  const requestedUrls = [];
  const result = await withStub(
    {},
    async (url) => {
      requestedUrls.push(String(url));
      return {
        ok: true,
        json: async () => [{
          lat: '30.2672',
          lon: '-97.7431',
          display_name: 'Austin, Travis County, Texas, USA',
          place_rank: 16,
          addresstype: 'city',
          boundingbox: ['30.10', '30.50', '-97.95', '-97.55'],
        }],
      };
    },
    () => forwardGeocode('austin'),
  );
  assert.ok(requestedUrls[0].startsWith('/api/nominatim/search'), 'must hit the server-side proxy, not Nominatim directly');
  assert.deepEqual(result, {
    lat: 30.2672,
    lng: -97.7431,
    label: 'Austin, Travis County, Texas, USA',
    types: ['locality'],
    viewport: { southwest: { lat: 30.10, lng: -97.95 }, northeast: { lat: 30.50, lng: -97.55 } },
    place: {
      name: undefined,
      display_name: 'Austin, Travis County, Texas, USA',
      country_code: undefined,
      category: undefined,
      type: undefined,
      addresstype: 'city',
      place_rank: 16,
      boundingbox: ['30.10', '30.50', '-97.95', '-97.55'],
    },
  });
});

test('forwardGeocode: an empty Nominatim result array resolves to null', async () => {
  const result = await withStub(
    {},
    async () => ({ ok: true, json: async () => [] }),
    () => forwardGeocode('nowhere at all'),
  );
  assert.equal(result, null);
});

// A failed search must not read as "no such place" (it used to resolve to null).
for (const status of [502, 429, 500]) {
  test(`forwardGeocode: HTTP ${status} from the proxy is a failed search, not a missing place`, async () => {
    await withStub(
      {},
      async () => ({ ok: false, status, json: async () => ({}) }),
      () => assert.rejects(
        forwardGeocode('austin'),
        (error) => isGeocodeUpstreamError(error) && error.reason === 'upstream' && error.message.includes(String(status)),
      ),
    );
  });
}

test('forwardGeocode: a timeout or network error is a failed search', async () => {
  for (const failure of [new DOMException('timed out', 'TimeoutError'), new TypeError('fetch failed')]) {
    await withStub(
      {},
      async () => { throw failure; },
      () => assert.rejects(forwardGeocode('austin'), isGeocodeUpstreamError),
    );
  }
});

test('forwardGeocode: an unreadable or non-list answer is a failed search', async () => {
  for (const json of [async () => { throw new SyntaxError('bad json'); }, async () => ({ error: 'x' })]) {
    await withStub({}, async () => ({ ok: true, json }), () => assert.rejects(forwardGeocode('austin'), isGeocodeUpstreamError));
  }
});

test('forwardGeocode: a lookup the caller aborted is rethrown as the abort, not as a search failure', async () => {
  const controller = new AbortController();
  controller.abort();
  await withStub(
    {},
    async (url, { signal }) => { throw signal.reason; },
    () => assert.rejects(
      forwardGeocode('austin', { signal: controller.signal }),
      (error) => error.name === 'AbortError' && !isGeocodeUpstreamError(error),
    ),
  );
});

test('forwardGeocode: the error message never carries the searched text', async () => {
  await withStub(
    {},
    async () => ({ ok: false, status: 502, json: async () => ({}) }),
    () => assert.rejects(forwardGeocode('my secret place'), (error) => !error.message.includes('secret')),
  );
});

test('forwardGeocode: Google statuses other than OK/ZERO_RESULTS are failed searches', async () => {
  const win = { __GEOCODE_PROVIDER__: 'google', __GOOGLE_MAPS_PROXY_AVAILABLE__: true };
  await withStub(win, async () => ({ json: async () => ({ status: 'OVER_QUERY_LIMIT' }) }),
    () => assert.rejects(forwardGeocode('austin'), isGeocodeUpstreamError));
  assert.equal(await withStub(win, async () => ({ json: async () => ({ status: 'ZERO_RESULTS', results: [] }) }),
    () => forwardGeocode('austin')), null);
});

test('forwardGeocode: the proxy owns language and limit, so the client sends only the query and the view', async () => {
  const urls = [];
  await withStub({}, async (url) => { urls.push(String(url)); return { ok: true, json: async () => [] }; },
    () => forwardGeocode('lombok', { viewportBias: { south: -8.9, west: 114.9, north: -8.4, east: 115.5 } }));
  const keys = [...new URL(urls[0], 'http://localhost').searchParams.keys()].sort();
  assert.deepEqual(keys, ['q', 'viewbox']);
});

test('forwardGeocode: viewportBias becomes a Nominatim viewbox=lon,lat,lon,lat param', async () => {
  const requestedUrls = [];
  await withStub(
    {},
    async (url) => {
      requestedUrls.push(String(url));
      return { ok: true, json: async () => [] };
    },
    () => forwardGeocode('sixth street', {
      viewportBias: { south: 30.1, west: -97.95, north: 30.5, east: -97.55 },
    }),
  );
  const params = new URL(requestedUrls[0], 'http://localhost').searchParams;
  assert.equal(params.get('viewbox'), '-97.95,30.5,-97.55,30.1');
});

const NOMINATIM_BIAS = { south: -6.4, west: 106.6, north: -6.0, east: 107.0 };
const nominatimHit = (lat, lon, category, rank, importance, name) => ({
  lat: String(lat), lon: String(lon), category, type: 'x', place_rank: rank, importance, display_name: name,
});
const street = nominatimHit(-6.3, 106.84, 'highway', 26, 0.05, 'TLK Kupang, Jakarta');
const kotaKupang = nominatimHit(-10.16, 123.6, 'boundary', 16, 0.52, 'Kupang, Nusa Tenggara Timur');

/** Answer biased requests (those carrying a viewbox) and unbiased ones separately. */
const biasAwareFetch = (biased, unbiased, calls = []) => async (url) => {
  const hasBias = new URL(String(url), 'http://localhost').searchParams.has('viewbox');
  calls.push(hasBias ? 'biased' : 'unbiased');
  const body = hasBias ? biased : unbiased;
  if (body instanceof Error) throw body;
  return { ok: true, json: async () => [body] };
};

test('forwardGeocode: a clearly more important unbiased city beats a biased namesake street', async () => {
  const calls = [];
  const result = await withStub(
    {},
    biasAwareFetch(street, kotaKupang, calls),
    () => forwardGeocode('kupang', { viewportBias: NOMINATIM_BIAS }),
  );
  assert.deepEqual(calls, ['biased', 'unbiased']);
  assert.equal(result.label, 'Kupang, Nusa Tenggara Timur');
});

test('forwardGeocode: a biased city needs no second lookup', async () => {
  const calls = [];
  const result = await withStub(
    {},
    biasAwareFetch(kotaKupang, street, calls),
    () => forwardGeocode('kupang', { viewportBias: NOMINATIM_BIAS }),
  );
  assert.deepEqual(calls, ['biased']);
  assert.equal(result.label, 'Kupang, Nusa Tenggara Timur');
});

test('forwardGeocode: without a viewport there is nothing to cross-check', async () => {
  const calls = [];
  await withStub({}, biasAwareFetch(street, kotaKupang, calls), () => forwardGeocode('kupang'));
  assert.deepEqual(calls, ['unbiased']);
});

test('forwardGeocode: a failed cross-check keeps the biased hit instead of failing the search', async () => {
  const result = await withStub(
    {},
    biasAwareFetch(street, new Error('network down')),
    () => forwardGeocode('kupang', { viewportBias: NOMINATIM_BIAS }),
  );
  assert.equal(result.label, 'TLK Kupang, Jakarta');
});

test('forwardGeocode: window.__GEOCODE_PROVIDER__="google" reverts to Google Geocoding via the server proxy', async () => {
  const requestedUrls = [];
  const result = await withStub(
    { __GEOCODE_PROVIDER__: 'google', __GOOGLE_MAPS_PROXY_AVAILABLE__: true },
    async (url) => {
      requestedUrls.push(String(url));
      return {
        json: async () => ({
          status: 'OK',
          results: [{
            formatted_address: 'Austin, TX, USA',
            types: ['locality', 'political'],
            geometry: { location: { lat: 30.2672, lng: -97.7431 }, viewport: null },
          }],
        }),
      };
    },
    () => forwardGeocode('austin', { viewportBias: { south: 30.1, west: -97.9, north: 30.4, east: -97.6 } }),
  );
  const requested = new URL(requestedUrls[0], 'http://localhost');
  assert.equal(requested.pathname, '/api/google/geocode', 'google mode must go through the same-origin proxy');
  assert.equal(requested.searchParams.get('address'), 'austin');
  assert.equal(requested.searchParams.get('bounds'), '30.1000,-97.9000|30.4000,-97.6000');
  assert.equal(requested.searchParams.has('key'), false, 'the browser never sends a Google key');
  assert.equal(result.label, 'Austin, TX, USA');
  assert.deepEqual(result.types, ['locality', 'political']);
});

test('forwardGeocode: google requested but the Google proxy unavailable (no key, or no `premium`) → Nominatim', async () => {
  const requestedUrls = [];
  const result = await withStub(
    { __GEOCODE_PROVIDER__: 'google', __GOOGLE_MAPS_PROXY_AVAILABLE__: false },
    async (url) => {
      requestedUrls.push(String(url));
      return { ok: true, json: async () => [{ lat: '30.2672', lon: '-97.7431', display_name: 'Austin, Texas', place_rank: 16 }] };
    },
    () => forwardGeocode('austin'),
  );
  assert.deepEqual(requestedUrls.map((url) => new URL(url, 'http://localhost').pathname), ['/api/nominatim/search']);
  assert.equal(result.label, 'Austin, Texas');
  assert.equal(result.lat, 30.2672);
});

test('forwardGeocode without premium: typed refusal, no network call; with premium it searches', async () => {
  let calls = 0;
  const fetchImpl = async () => { calls += 1; return new Response('[]', { status: 200 }); };
  await withStub({ __PREMIUM_LOCKED__: true }, fetchImpl, async () => {
    assert.equal(activeGeocodeProvider(), 'none');
    await assert.rejects(forwardGeocode('Paris'), (error) => error instanceof PremiumRequiredError && isPremiumRequiredError(error) && error.reason === 'premium-required');
    assert.equal(calls, 0);
  });
  await withStub({}, fetchImpl, async () => {
    assert.equal(activeGeocodeProvider(), 'nominatim');
    assert.equal(await forwardGeocode('Paris'), null);
    assert.ok(calls > 0);
  });
});
