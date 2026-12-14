// src/geocodeQueryAlias.test.mjs — Indonesian continent/ocean names -> English query.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { aliasGeocodeQuery } from './geocodeQueryAlias.js';
import { pickGeocodeCandidate } from './geocodeCandidatePick.js';
import { forwardGeocode } from './geocodeProvider.js';

test('aliasGeocodeQuery maps continents and oceans, with or without the prefix', () => {
  const cases = {
    'benua asia': 'Asia', 'Benua Afrika': 'Africa', afrika: 'Africa', asia: 'Asia', eropa: 'Europe',
    'benua eropa': 'Europe', 'amerika utara': 'North America', 'benua amerika selatan': 'South America',
    'benua australia': 'Oceania', oseania: 'Oceania', 'benua antartika': 'Antarctica',
    'samudra hindia': 'Indian Ocean', 'Lautan Pasifik': 'Pacific Ocean', pasifik: 'Pacific Ocean',
    'samudra atlantik': 'Atlantic Ocean', 'samudra arktik': 'Arctic Ocean', 'samudra selatan': 'Southern Ocean',
  };
  for (const [query, want] of Object.entries(cases)) assert.equal(aliasGeocodeQuery(query), want, query);
});

test('aliasGeocodeQuery leaves other places alone', () => {
  for (const query of ['australia', 'Benua Melayu Darat', 'Samudra Hotel', 'Pulau Jawa', 'Jawa', 'benua', 'hindia', 'selatan', '', null]) {
    assert.equal(aliasGeocodeQuery(query), null, String(query));
  }
});

test('pickGeocodeCandidate prefers the continent over a namesake bank', () => {
  const bank = { name: 'Bank Central Asia', display_name: 'Bank Central Asia, Jalan Ahmad Yani, Pontianak', category: 'amenity', type: 'bank', place_rank: 30, importance: 0.1 };
  const asia = { name: 'Asia', display_name: 'Asia', category: 'place', type: 'continent', addresstype: 'continent', place_rank: 2, importance: 0.8 };
  assert.equal(pickGeocodeCandidate([bank, asia], aliasGeocodeQuery('benua asia')), asia);
});

test('forwardGeocode sends the cleaned query to Nominatim and to premium Google', async () => {
  const seen = [];
  const nominatimHit = [{ name: 'Africa', display_name: 'Africa', category: 'place', type: 'continent', addresstype: 'continent', place_rank: 2, lat: '1', lon: '17', boundingbox: ['-35', '37', '-17', '51'] }];
  const run = async (win, reply) => {
    const prior = { w: globalThis.window, f: globalThis.fetch, had: Object.hasOwn(globalThis, 'window') };
    globalThis.window = win;
    globalThis.fetch = async (url) => { seen.push(new URL(String(url), 'http://localhost')); return { ok: true, json: async () => reply }; };
    try { return await forwardGeocode('benua afrika'); } finally {
      globalThis.fetch = prior.f;
      if (prior.had) globalThis.window = prior.w; else delete globalThis.window;
    }
  };
  const nominatim = await run({}, nominatimHit);
  assert.equal(seen[0].searchParams.get('q'), 'Africa');
  assert.equal(nominatim.label, 'Africa');
  seen.length = 0;
  const google = await run(
    { __GEOCODE_PROVIDER__: 'google', __GOOGLE_MAPS_PROXY_AVAILABLE__: true },
    { status: 'OK', results: [{ formatted_address: 'Africa', types: ['continent'], geometry: { location: { lat: 1, lng: 17 }, viewport: null } }] },
  );
  assert.equal(seen[0].searchParams.get('address'), 'Africa');
  assert.equal(google.label, 'Africa');
});
