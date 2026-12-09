// Integrity of the bundled capitals table (src/data/local_data/capitals/capitals.json).
//
// Run with: node --test src/data/capitalsData.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { normalizePlaceName } from '../placeCapitals.js';

const FILE = new URL('./local_data/capitals/capitals.json', import.meta.url);
const table = JSON.parse(fs.readFileSync(FILE, 'utf8'));
const MAX_BYTES = 80 * 1024;
const SECTIONS = ['countries', 'provinces', 'islands'];

test('the table stays small', () => {
  assert.ok(fs.statSync(FILE).size < MAX_BYTES, `${fs.statSync(FILE).size} bytes`);
});

test('provenance is recorded', () => {
  const { meta } = table;
  assert.match(meta.commit, /^[0-9a-f]{40}$/);
  assert.match(meta.fetched, /^\d{4}-\d{2}-\d{2}$/);
  assert.match(meta.url, /^https:\/\/.+populated_places_simple\.geojson$/);
  assert.match(meta.license, /^Public domain/);
});

test('every entry has a name, a city, a source and in-range coordinates', () => {
  for (const section of SECTIONS) {
    assert.ok(table[section].length > 0, section);
    for (const entry of table[section]) {
      const where = `${section}/${entry.name}`;
      assert.ok(entry.name && entry.city && entry.source, where);
      assert.ok(Number.isFinite(entry.lat) && entry.lat >= -90 && entry.lat <= 90, `${where} lat`);
      assert.ok(Number.isFinite(entry.lon) && entry.lon >= -180 && entry.lon <= 180, `${where} lon`);
      assert.match(entry.cc, /^[a-z]{2}$/, `${where} cc`);
    }
  }
});

test('islands are marked curated; Indonesia and every province are present', () => {
  assert.ok(table.islands.every((entry) => entry.curated === true));
  assert.equal(table.countries.find((entry) => entry.cc === 'id').city, 'Jakarta');
  assert.equal(table.provinces.length, 34);
});

test('no two entries of a section share a name, alias or country code', () => {
  for (const section of SECTIONS) {
    const seen = new Map();
    for (const entry of table[section]) {
      for (const key of new Set([entry.name, ...entry.aliases].map(normalizePlaceName))) {
        assert.ok(!seen.has(key) || seen.get(key) === entry, `${section}: "${key}" names ${seen.get(key)?.name} and ${entry.name}`);
        seen.set(key, entry);
      }
    }
  }
  const codes = table.countries.map((entry) => entry.cc);
  assert.equal(new Set(codes).size, codes.length, 'country codes are unique');
});
