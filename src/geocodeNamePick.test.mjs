// Name match (2026-12): the place whose NAME is the query beats a view-biased namesake.
// The real Bali answers live in geocodePlaceSearch.test.mjs; these are small cases.
import test from 'node:test';
import assert from 'node:assert/strict';
import { needsUnbiasedCheck, pickGeocodeCandidate, queryVariant } from './geocodeCandidatePick.js';

// test-only: shapes follow live Nominatim answers.
const hit = (name, category, type, rank, importance, extra = {}) => ({
  name, display_name: `${name}, somewhere`, category, type, addresstype: type, place_rank: rank, importance, ...extra,
});

test('a name match beats a view-biased hit that only contains the words, whatever its rank', () => {
  const shop = hit('Mentawai Art', 'shop', 'art', 30, 0.0);
  const archipelago = hit('Mentawai Islands', 'place', 'archipelago', 22, 0.34);
  assert.equal(pickGeocodeCandidate([shop, archipelago], 'Mentawai'), archipelago);
});

test('case, diacritics and filler words (pulau, kota, island, the) do not break a name match', () => {
  const street = hit('Jalan Pulau Lombok', 'highway', 'residential', 26, 0.05);
  const island = hit('Lombok', 'place', 'island', 17, 0.54);
  assert.equal(pickGeocodeCandidate([street, island], 'PULAU LOMBOK'), island);
  assert.equal(pickGeocodeCandidate([street, island], 'Lombok Island'), island);
  const city = hit('Zurich', 'boundary', 'city', 16, 0.75);
  assert.equal(pickGeocodeCandidate([hit('Asuransi Zurich', 'office', 'insurance', 30, 0.5), city], 'Zürich'), city);
  const kupang = hit('Kupang', 'boundary', 'city', 16, 0.5);
  assert.equal(pickGeocodeCandidate([street, kupang], 'kota kupang'), kupang);
});

test('an alternative name from namedetails counts (Monas = National Monument)', () => {
  const cafe = hit('Bakso Monas', 'amenity', 'cafe', 30, 0);
  const monument = hit('National Monument', 'historic', 'monument', 30, 0.43, { namedetails: { short_name: 'Monas' } });
  const village = hit('Monas', 'place', 'village', 19, 0.18);
  assert.equal(pickGeocodeCandidate([cafe, monument, village], 'Monas'), monument);
});

test('islands, regions, states, countries and continents count as major places', () => {
  const street = hit('Jalan X', 'highway', 'residential', 26, 0.05);
  for (const type of ['island', 'archipelago', 'region', 'state', 'country', 'continent']) {
    const area = hit('Elsewhere', 'place', type, 17, 0.4);
    assert.equal(needsUnbiasedCheck(area), false, type);
    assert.equal(pickGeocodeCandidate([street, area], 'unrelated'), area, type);
  }
});

test('an island, region or country outranks a village of the same name, even if the village is more important', () => {
  const village = hit('Scandinavia', 'boundary', 'village', 16, 0.38);
  const region = hit('Scandinavia', 'place', 'region', 18, 0.16);
  assert.equal(pickGeocodeCandidate([village, region], 'Scandinavia'), region);
});

test('equal names keep the view-biased order: "Capitol" near Austin is the Austin one', () => {
  const austin = hit('Capitol', 'amenity', 'townhall', 30, 0.31, { display_name: 'Capitol, Austin, Texas' });
  const washington = hit('Capitol', 'amenity', 'townhall', 30, 0.45, { display_name: 'Capitol, Washington, D.C.' });
  assert.equal(pickGeocodeCandidate([austin, washington], 'Capitol'), austin);
  assert.equal(pickGeocodeCandidate([washington, austin], 'Capitol'), washington);
});

test('equal names: a clearly more important city still beats the biased small namesake', () => {
  const village = hit('Springfield', 'place', 'village', 19, 0.2);
  const city = hit('Springfield', 'boundary', 'city', 16, 0.7);
  assert.equal(pickGeocodeCandidate([village, city], 'Springfield'), city);
});

test('an exact name at rank <= 24 beats an equally named street or POI that is not less important', () => {
  const ferry = hit('Nusa Penida', 'amenity', 'ferry_terminal', 30, 0.0);
  const town = hit('Nusa Penida', 'place', 'suburb', 20, 0.0);
  assert.equal(pickGeocodeCandidate([ferry, town], 'Nusa Penida'), town);
});

test('without any name match the old importance override applies', () => {
  const nearby = hit('Kupang Kota', 'place', 'village', 19, 0.17);
  const city = hit('Kupang', 'boundary', 'city', 16, 0.52);
  assert.equal(pickGeocodeCandidate([nearby, city], 'something else'), city);
  assert.equal(pickGeocodeCandidate([nearby, city]), city);
});

test('the pick is deterministic and does not reorder or mutate its input', () => {
  const list = [hit('A', 'amenity', 'cafe', 30, 0), hit('B', 'place', 'island', 17, 0.5), hit('B', 'place', 'island', 17, 0.5)];
  const copy = JSON.parse(JSON.stringify(list));
  const first = pickGeocodeCandidate(list, 'B');
  assert.equal(pickGeocodeCandidate(list, 'B'), first);
  assert.deepEqual(list, copy);
});

test('a major top hit with the query name needs no cross-check; a major hit with another name does', () => {
  const png = hit('Papua New Guinea', 'boundary', 'country', 4, 0.74);
  const papua = hit('Papua', 'boundary', 'state', 8, 0.63);
  assert.equal(needsUnbiasedCheck(png, 'Papua'), true);
  assert.equal(needsUnbiasedCheck(papua, 'Papua'), false);
  assert.equal(pickGeocodeCandidate([png, papua], 'Papua'), papua);
});

test('queryVariant strips leading and trailing filler words and is null when there are none', () => {
  assert.equal(queryVariant('Pulau Sulawesi'), 'Sulawesi');
  assert.equal(queryVariant('the New Zealand'), 'New Zealand');
  assert.equal(queryVariant('New Zealand country'), 'New Zealand');
  assert.equal(queryVariant('Kota Kupang'), 'Kupang');
  assert.equal(queryVariant('Lombok'), null);
  assert.equal(queryVariant('Isle of Man'), null);
  assert.equal(queryVariant('Island'), null);
  assert.equal(queryVariant(''), null);
});
