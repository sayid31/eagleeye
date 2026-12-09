// scripts/build-place-capitals.mjs — builds src/data/local_data/capitals/capitals.json.
//
// Usage: node scripts/build-place-capitals.mjs <ne_10m_populated_places_simple.geojson> <out.json> <fetched-date>
//
// Every coordinate is read from the Natural Earth populated-places file (public domain);
// the hand-written names, aliases and city choices live in placeCapitalsSpec.mjs.
// Download (pinned commit): see DATA_SOURCES.md "Capitals and main cities".
import fs from 'node:fs';
import {
  PROVINCES, ISLANDS, COUNTRY_ALIASES, COUNTRY_PICKS, COUNTRY_ISO2, CITY_RENAMES,
} from './placeCapitalsSpec.mjs';

const SOURCE_COMMIT = 'ca96624a56bd078437bca8184e78163e5039ad19';
const SOURCE_FILE = 'geojson/ne_10m_populated_places_simple.geojson';
const NO_ISO2 = '-99';

const [inputPath, outputPath, fetchedOn] = process.argv.slice(2);
if (!inputPath || !outputPath || !/^\d{4}-\d{2}-\d{2}$/.test(fetchedOn || '')) {
  console.error('usage: node build-place-capitals.mjs <populated-places.geojson> <out.json> <YYYY-MM-DD>');
  process.exit(2);
}

const places = JSON.parse(fs.readFileSync(inputPath, 'utf8')).features.map((f) => f.properties);
const round = (n) => Math.round(n * 1e4) / 1e4;
const point = (p) => ({ lat: round(p.latitude), lon: round(p.longitude) });
const cityName = (p) => (CITY_RENAMES[p.name] || p.name).replace(/\s+/g, ' ').trim();

/** The most populous Indonesian place of that name (the file lists Bandar Lampung twice). */
function indonesianCity(name) {
  const hits = places.filter((p) => p.adm0_a3 === 'IDN' && (p.name === name || p.nameascii === name));
  if (!hits.length) throw new Error(`city "${name}" is not in the Natural Earth file`);
  return hits.reduce((best, p) => (p.pop_max > best.pop_max ? p : best));
}

function countryCapital(code, candidates) {
  if (candidates.length === 1) return candidates[0];
  const pick = candidates.find((p) => p.name === COUNTRY_PICKS[code]);
  if (!pick) {
    throw new Error(`${code} has ${candidates.length} Admin-0 capitals; add one to COUNTRY_PICKS`);
  }
  return pick;
}

function buildCountries() {
  const byCode = new Map();
  for (const p of places) {
    if (p.featurecla !== 'Admin-0 capital') continue;
    if (!byCode.has(p.adm0_a3)) byCode.set(p.adm0_a3, []);
    byCode.get(p.adm0_a3).push(p);
  }
  const out = [];
  for (const [code, candidates] of byCode) {
    const cap = countryCapital(code, candidates);
    const cc = cap.iso_a2 === NO_ISO2 ? COUNTRY_ISO2[code] : cap.iso_a2.toLowerCase();
    if (!cc) {
      // Unrecognised states (Somaliland) have no ISO code Nominatim could report; left out.
      console.warn(`skipped ${code} (${cap.adm0name}): no ISO alpha-2 and none in COUNTRY_ISO2`);
      continue;
    }
    out.push({
      name: cap.adm0name,
      aliases: COUNTRY_ALIASES[code] || [],
      cc,
      city: cityName(cap),
      ...point(cap),
      source: 'natural-earth',
      alternatives: candidates.filter((p) => p !== cap).map((p) => p.name),
    });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

function buildProvinces() {
  const out = [];
  for (const [name, aliases, city] of PROVINCES) {
    if (!city) continue;
    const p = indonesianCity(city);
    out.push({
      name, aliases, cc: 'id', city: cityName(p), ...point(p),
      source: 'natural-earth', featureClass: p.featurecla,
    });
  }
  return out;
}

function buildIslands() {
  return ISLANDS.map(([name, aliases, city, cc]) => {
    const p = indonesianCity(city);
    return {
      name, aliases, cc, city: p.name, ...point(p), source: 'natural-earth', curated: true,
    };
  });
}

const table = {
  meta: {
    source: 'Natural Earth 10m populated places (simple)',
    url: `https://raw.githubusercontent.com/nvkelso/natural-earth-vector/${SOURCE_COMMIT}/${SOURCE_FILE}`,
    commit: SOURCE_COMMIT,
    fetched: fetchedOn,
    license: 'Public domain (https://www.naturalearthdata.com/about/terms-of-use/)',
    note: 'Countries: featurecla "Admin-0 capital". Provinces: Indonesian city by name. Islands: curated pick, Natural Earth coordinates.',
  },
  countries: buildCountries(),
  provinces: buildProvinces(),
  islands: buildIslands(),
};
fs.writeFileSync(outputPath, `${JSON.stringify(table)}\n`);
console.log(`wrote ${outputPath}: ${table.countries.length} countries, ${table.provinces.length} provinces, ${table.islands.length} islands`);
