// Place search from a Bali view, end to end through forwardGeocode with the proxy
// answers replaced by REAL Nominatim responses (limit=5, accept-language=en,
// recorded 2026-12 with the Bali viewbox for the biased ones). The question each
// case answers: does the search fly to the place the person means, not to a
// street, shop or cafe that merely shares the words and sits near the camera?
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { forwardGeocode } from './geocodeProvider.js';

const FIXTURE = JSON.parse(readFileSync(new URL('./__fixtures__/nominatimSearchFromBali.json', import.meta.url), 'utf8'));
const BALI_VIEW = { south: -8.9, west: 114.9, north: -8.4, east: 115.5 };

/** Serve recorded answers by query + (biased|unbiased); records what was asked. */
function recordedFetch(calls = []) {
  return async (url) => {
    const params = new URL(String(url), 'http://localhost').searchParams;
    const kind = params.has('viewbox') ? 'biased' : 'unbiased';
    const key = `${params.get('q').replace(/[^A-Za-z0-9]+/g, '_')}_${kind}`;
    calls.push(key);
    if (!(key in FIXTURE)) throw new Error(`no recorded answer for ${key}`);
    return { ok: true, json: async () => FIXTURE[key] };
  };
}

async function searchFromBali(query, calls) {
  const prior = globalThis.fetch;
  const hadWindow = Object.hasOwn(globalThis, 'window');
  globalThis.window = {};
  globalThis.fetch = recordedFetch(calls);
  try {
    return await forwardGeocode(query, { viewportBias: BALI_VIEW });
  } finally {
    globalThis.fetch = prior;
    if (!hadWindow) delete globalThis.window;
  }
}

const EXPECTED = [
  // [query, label starts with, what the view-biased top hit used to be]
  ['Lombok', 'Lombok, West Nusa Tenggara', 'a street (Jalan Pulau Lombok)'],
  ['Mentawai', 'Kepulauan Mentawai', 'an art shop'],
  ['Nusa Penida', 'Nusa Penida, Klungkung', 'a ferry terminal'],
  ['Monas', 'National Monument, Jalan Medan Merdeka', 'a bakso cafe'],
  ['Pulau Sulawesi', 'Sulawesi, Indonesia', 'a street (Jalan Pulau Sulawesi)'],
  ['Zürich', 'Zurich, District Zurich', 'an insurance office'],
  ['Papua', 'Papua, Indonesia', 'Papua New Guinea'],
  ['Scandinavia', 'Scandinavia, Sweden', 'a Wisconsin village'],
  ['New Zealand', 'New Zealand', 'the country (unchanged)'],
  ['the New Zealand', 'New Zealand', 'a pub'],
  ['New Zealand country', 'New Zealand', 'a street'],
];

for (const [query, label, was] of EXPECTED) {
  test(`searching "${query}" from a Bali view finds ${label} (was ${was})`, async () => {
    const calls = [];
    const result = await searchFromBali(query, calls);
    assert.ok(result, `no result for ${query}`);
    assert.ok(result.label.startsWith(label), `${query} -> ${result.label}`);
    assert.ok(calls.length <= 3, `at most the view-biased, the unbiased and the filler-free lookup: ${calls}`);
  });
}
