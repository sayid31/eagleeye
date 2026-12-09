// placeCapitals picks the capital / main city a country, province or island search centres
// on, behind a guard, and never touches the altitude. Real Nominatim fixtures + the bundled table.
//
// Run with: node --test src/placeCapitals.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { planPlaceFraming } from './placeFraming.js';
import { findCapital, normalizePlaceName, BOX_PADDING_RATIO } from './placeCapitals.js';

const readJson = (path) => JSON.parse(fs.readFileSync(new URL(path, import.meta.url), 'utf8'));
const PLACES = readJson('./__fixtures__/nominatimPlaces.json');
const FROM_BALI = readJson('./__fixtures__/nominatimSearchFromBali.json');
const TABLE_URL = './data/local_data/capitals/capitals.json';
const TABLE = readJson(TABLE_URL);

/** A fixture as the geocoder hands it over: Nominatim's `name` is the query's place. */
const hitOf = (key, extra = {}) => ({ ...PLACES[key], name: PLACES[key].query, ...extra });
const planOf = (hit) => planPlaceFraming(hit);
const capitalOf = (hit) => findCapital(hit, planOf(hit), TABLE);

test('a province centres on its capital city, inside the box', () => {
  const cap = capitalOf(hitOf('sulawesiSelatan'));
  assert.equal(cap.city, 'Makassar');
  assert.equal(cap.source, 'capital');
  // Jawa Timur: no fixture; box approximated from Nominatim (test-only), Surabaya lies inside it.
  const jatim = {
    name: 'Jawa Timur', category: 'boundary', type: 'administrative', addresstype: 'state', place_rank: 8,
    lat: '-7.5', lon: '112.2', boundingbox: ['-9.1', '-5.0', '110.8', '116.3'], country_code: 'id',
  };
  const surabaya = capitalOf(jatim);
  assert.equal(surabaya.city, 'Surabaya');
  assert.ok(surabaya.lat > -7.3 && surabaya.lat < -7.2 && surabaya.lon > 112.7 && surabaya.lon < 112.8);
});

test('a country centres on the capital the data names', () => {
  assert.equal(capitalOf(hitOf('newZealand')).city, 'Wellington');
  assert.equal(capitalOf(hitOf('indonesia')).city, 'Jakarta');
  assert.equal(capitalOf(hitOf('japan')).city, 'Tokyo');
  assert.equal(capitalOf(hitOf('france')).city, 'Paris');
});

test('a country code beats a differently spelled name', () => {
  const hit = hitOf('japan', { name: '日本', country_code: 'jp' });
  assert.equal(capitalOf(hit).city, 'Tokyo');
});

test('islands use their curated main city, with the island-main source', () => {
  for (const [key, city] of [['sulawesi', 'Makassar'], ['java', 'Jakarta'], ['bali', 'Denpasar'], ['sumatra', 'Medan'], ['flores', 'Maumere']]) {
    const cap = capitalOf(hitOf(key));
    assert.equal(cap.city, city, key);
    assert.equal(cap.source, 'island-main', key);
  }
  const lombok = FROM_BALI.Lombok_unbiased[0] || FROM_BALI.Lombok_unbiased;
  assert.equal(capitalOf({ ...lombok, name: 'Lombok' }).city, 'Mataram');
});

test('Papua maps to the Indonesian side only', () => {
  const newGuinea = FROM_BALI.Papua_unbiased[0] || FROM_BALI.Papua_unbiased;
  const png = { ...newGuinea, name: 'Papua', country_code: 'pg' };
  assert.equal(capitalOf(png), null, 'the Papua New Guinea result is not the Indonesian island');
  // The same box, reported as Indonesian (test-only): Jayapura lies inside the island's box.
  assert.equal(capitalOf({ ...newGuinea, name: 'Pulau Papua', country_code: 'id' }).city, 'Jayapura');
  assert.equal(capitalOf({ ...newGuinea, name: 'New Guinea' }), null);
});

test('only Indonesia has province data: Texas, Hawaii and Tasmania are not covered', () => {
  for (const key of ['texas', 'hawaii', 'tasmania']) assert.equal(capitalOf(hitOf(key)), null, key);
});

test('cities, districts, natural features, seas, continents and POIs never match', () => {
  for (const key of ['makassar', 'ubud', 'danauToba', 'himalayas', 'mountEverest', 'javaSea', 'asia', 'eiffelTower']) {
    assert.equal(capitalOf(hitOf(key)), null, key);
  }
  // A sea named like a province, and a city named like a country, stay out.
  assert.equal(capitalOf({ ...hitOf('javaSea'), name: 'Jawa Timur' }), null);
  assert.equal(capitalOf(hitOf('makassar', { name: 'Indonesia' })), null);
});

test('islands without a single main city keep the box centre', () => {
  assert.equal(capitalOf(hitOf('kalimantan')), null);
});

test('an ambiguous name matches nothing', () => {
  const twice = {
    countries: [
      { name: 'Alpha', aliases: ['dup'], cc: 'aa', city: 'A', lat: 1, lon: 1 },
      { name: 'Beta', aliases: ['dup'], cc: 'bb', city: 'B', lat: 1, lon: 1 },
    ],
  };
  const hit = { name: 'Dup', type: 'country', addresstype: 'country', place_rank: 4, lat: '1', lon: '1', boundingbox: ['0', '2', '0', '2'] };
  assert.equal(findCapital(hit, planOf(hit), twice), null);
  // A result that states its country excludes the other country's entry.
  assert.equal(findCapital({ ...hit, country_code: 'bb' }, planOf(hit), twice).city, 'B');
});

test('the guard rejects a capital outside the box (padded by 5%)', () => {
  const aceh = hitOf('aceh');
  assert.equal(capitalOf(aceh).city, 'Banda Aceh');
  const [south, north, west, east] = aceh.boundingbox.map(Number);
  const capital = TABLE.provinces.find((p) => p.name === 'Aceh');
  // Move the north edge so Banda Aceh sits just beyond the padding, then just inside it.
  const span = north - south;
  const justOut = capital.lat - span * BOX_PADDING_RATIO - 0.05;
  const justIn = capital.lat - span * BOX_PADDING_RATIO + 0.05;
  assert.equal(capitalOf({ ...aceh, boundingbox: [south, justOut, west, east].map(String) }), null);
  assert.equal(capitalOf({ ...aceh, boundingbox: [south, justIn, west, east].map(String) }).city, 'Banda Aceh');
});

test('with an untrusted box the capital must lie within the extent around the result point', () => {
  // New Zealand: antimeridian box, framed around its point; Wellington is ~170 km from it.
  const nz = hitOf('newZealand');
  assert.equal(planOf(nz).distrust, 'antimeridian');
  assert.equal(capitalOf(nz).city, 'Wellington');
  // The same result with its point moved to Europe: Wellington is far outside the extent.
  assert.equal(capitalOf({ ...nz, lat: '48.8', lon: '2.3' }), null);
  // Russia (antimeridian box, point in Siberia): Moscow is outside the 4,500 km framing extent.
  assert.equal(capitalOf(hitOf('russia')), null);
});

test('the altitude, pitch and heading are those of planPlaceFraming, with or without the capital', () => {
  for (const key of ['sulawesi', 'java', 'bali', 'sulawesiSelatan', 'aceh', 'indonesia', 'newZealand', 'japan', 'unitedStates']) {
    const hit = hitOf(key);
    const before = planOf(hit);
    const cap = findCapital(hit, before, TABLE);
    const after = planOf(hit);
    assert.deepEqual(after, before, `${key}: finding the capital must not alter the plan`);
    if (key !== 'unitedStates') assert.ok(cap, key);
    assert.ok(before.altitudeM > 0 && before.pitchDeg === -90);
  }
});

test('names normalise: case, diacritics and filler words', () => {
  assert.equal(normalizePlaceName('Provinsi Jawa Timur'), 'jawa timur');
  assert.equal(normalizePlaceName('PULAU SULAWESI'), 'sulawesi');
  assert.equal(normalizePlaceName('Sulawesi Island'), 'sulawesi');
  assert.equal(normalizePlaceName('Kingdom of Norway'), 'norway');
  assert.equal(normalizePlaceName('Republik Indonesia'), 'indonesia');
  assert.equal(normalizePlaceName('Special Region of Yogyakarta'), 'yogyakarta');
  assert.equal(normalizePlaceName('Côte d’Ivoire'), 'cote d ivoire');
  assert.equal(normalizePlaceName('Kepulauan Riau'), 'kepulauan riau', 'must stay distinct from Riau');
  assert.equal(normalizePlaceName(null), '');
});

test('aliases in English and Indonesian reach the same capital', () => {
  const province = (name) => ({ name, category: 'boundary', type: 'administrative', addresstype: 'state', place_rank: 8, country_code: 'id', lat: '-7.5', lon: '112.2', boundingbox: ['-9.1', '-5.0', '110.8', '116.3'] });
  for (const name of ['Jawa Timur', 'East Java', 'Provinsi Jawa Timur']) assert.equal(capitalOf(province(name))?.city, 'Surabaya', name);
});
