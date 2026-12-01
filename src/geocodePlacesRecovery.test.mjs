import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  acceptPlacesRecovery,
  pickPlacesRecovery,
  placeNameTokens,
  placesNameMatches,
  placesTypeIsPlace,
} from './geocodePlacesRecovery.js';

// test-only: Places hits shaped like placesTextSearchHits output, all inside the 8 km bound.
const TOKO = { label: 'Toko Singaraja', types: ['store', 'point_of_interest', 'establishment'], distanceM: 900 };
const JALAN = { label: 'Jalan Singaraja', types: ['route'], distanceM: 1500 };
const LOCALITY = { label: 'Singaraja', types: ['locality', 'political'], distanceM: 4000 };
const CAPITOL = { label: 'Texas State Capitol', types: ['tourist_attraction', 'point_of_interest', 'establishment'], distanceM: 600 };

test('only the locality of three "Singaraja" hits is accepted', () => {
  assert.deepEqual(acceptPlacesRecovery('Singaraja', TOKO), { accept: false, reason: 'places-recovery-rejected-type' });
  assert.deepEqual(acceptPlacesRecovery('Singaraja', JALAN), { accept: false, reason: 'places-recovery-rejected-type' });
  assert.deepEqual(acceptPlacesRecovery('Singaraja', LOCALITY), { accept: true, reason: 'places-recovery-accepted' });
  const picked = pickPlacesRecovery('Singaraja, Buleleng, Bali', [TOKO, JALAN, LOCALITY], 8000);
  assert.equal(picked.hit, LOCALITY);
  assert.equal(picked.reason, 'places-recovery-accepted');
});

test('the Capitol landmark near Austin is still recovered', () => {
  assert.deepEqual(acceptPlacesRecovery('the Capitol', CAPITOL), { accept: true, reason: 'places-recovery-accepted' });
  assert.equal(pickPlacesRecovery('Capitol', [CAPITOL], 8000).hit, CAPITOL);
});

test('businesses and streets alone keep the geocoder result, with the reason of the top hit', () => {
  assert.deepEqual(pickPlacesRecovery('Singaraja', [TOKO, JALAN], 8000), { hit: null, reason: 'places-recovery-rejected-type' });
  const other = { label: 'Warung Bali', types: ['locality'], distanceM: 100 };
  assert.deepEqual(pickPlacesRecovery('Singaraja', [other], 8000), { hit: null, reason: 'places-recovery-rejected-name' });
  assert.deepEqual(pickPlacesRecovery('Singaraja', [{ ...LOCALITY, distanceM: 9000 }], 8000), { hit: null, reason: 'places-recovery-rejected-distance' });
  assert.deepEqual(pickPlacesRecovery('Singaraja', null, 8000), { hit: null, reason: 'places-recovery-no-hit' });
  assert.deepEqual(pickPlacesRecovery('Singaraja', [], 8000), { hit: null, reason: 'places-recovery-no-hit' });
});

test('a landmark type does not excuse a business type', () => {
  assert.equal(placesTypeIsPlace(['lodging', 'tourist_attraction']), false);
  assert.equal(placesTypeIsPlace(['clothing_store', 'point_of_interest']), false);
  assert.equal(placesTypeIsPlace(['point_of_interest', 'establishment']), false, 'a bare POI is not a landmark');
  assert.equal(placesTypeIsPlace(['administrative_area_level_2', 'political']), true);
  assert.equal(placesTypeIsPlace(['natural_feature']), true);
  assert.equal(placesTypeIsPlace(undefined), false);
});

test('names match as whole words, ignoring case, diacritics and Kota/Kabupaten', () => {
  assert.deepEqual(placeNameTokens('Kabupaten Bulèleng'), ['buleleng']);
  assert.equal(placesNameMatches('Kota Singaraja', 'Singaraja'), true);
  assert.equal(placesNameMatches('singaraja', 'Kota Singaraja'), true);
  assert.equal(placesNameMatches('Buleleng', 'Kabupaten Bulèleng'), true);
  assert.equal(placesNameMatches('São Paulo, Brazil', 'Sao Paulo'), true);
  assert.equal(placesNameMatches('Singaraja', 'Singarajaku Cell'), false, 'no substring of a longer word');
  assert.equal(placesNameMatches('Kota', 'Kota Tua'), false, 'only admin words → nothing to match');
  assert.equal(placesNameMatches('Texas State Capitol', 'Texas State Capitol'), true);
  assert.equal(placesNameMatches('State Capitol', 'Capitol Hill'), false);
  assert.equal(placesNameMatches('Singaraja', null), false);
});
