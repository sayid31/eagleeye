// src/placeCapitals.js — the capital or main city a country / province / island search centres on.
//
// A large place's box centre often lies in the sea or the mountains (East Java: the south
// coast), so the camera is centred on a recognisable city instead. Only the CENTRE moves; the
// altitude, pitch and heading stay exactly what `planPlaceFraming` produced. Pure matching
// over a bundled table (src/data/local_data/capitals/capitals.json, Natural Earth, public
// domain; provenance in DATA_SOURCES.md). Rationale: docs/DECISIONS.md 2026-12-09.
import { distanceM } from './placeFraming.js';
import { createRetryableLoader } from './data/retryableLoad.js';

/** Action Log `resolveReason` of a flight centred on a capital (allowlisted in actionPolicyTable.js). */
export const CENTRED_ON_CAPITAL_REASON = 'centred-on-capital';

/** The capital must lie inside the result's box grown by this share of each side. */
export const BOX_PADDING_RATIO = 0.05;

// Words that name the KIND of place, not the place. "kepulauan"/"islands" are NOT here:
// "Kepulauan Riau" must stay distinct from "Riau".
const FILLER = new Set([
  'provinsi', 'province', 'pulau', 'island', 'republik', 'republic', 'kingdom', 'kerajaan', 'negara',
  'state', 'of', 'the', 'daerah', 'istimewa', 'special', 'region', 'di',
]);

/** Lowercase, diacritic-free, punctuation-free name with filler words dropped. */
export function normalizePlaceName(text) {
  return String(text ?? '')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, ' ')
    .split(' ')
    .filter((word) => word && !FILLER.has(word))
    .join(' ');
}

/** The table is JSON in the bundle; it loads once, on the first large-place search. */
export const loadCapitalTable = createRetryableLoader(async () => {
  const mod = await import('./data/local_data/capitals/capitals.json', { with: { type: 'json' } });
  return mod.default || mod;
});

const indexCache = new WeakMap();

function indexSection(entries) {
  const byName = new Map();
  const byCode = new Map();
  for (const entry of entries) {
    if (entry.cc) byCode.set(entry.cc, entry);
    for (const key of new Set([entry.name, ...(entry.aliases || [])].map(normalizePlaceName))) {
      if (!key) continue;
      if (!byName.has(key)) byName.set(key, new Set());
      byName.get(key).add(entry);
    }
  }
  return { byName, byCode };
}

function indexFor(table) {
  if (!indexCache.has(table)) {
    indexCache.set(table, {
      countries: indexSection(table.countries || []),
      provinces: indexSection(table.provinces || []),
      islands: indexSection(table.islands || []),
    });
  }
  return indexCache.get(table);
}

/** Which table section a result may match, or null (seas, continents, cities, POIs...). */
function sectionFor(hit, kind) {
  const type = String(hit.type || '').toLowerCase();
  const addressType = String(hit.addresstype || '').toLowerCase();
  if (kind === 'country') return type === 'country' || addressType === 'country' ? 'countries' : null;
  if (kind !== 'region' || type === 'sea') return null;
  if (type === 'island' || addressType === 'island') return 'islands';
  if (addressType === 'state' || addressType === 'province') return 'provinces';
  return null;
}

function candidateKeys(hit) {
  const head = String(hit.display_name || '').split(',')[0];
  return [...new Set([hit.name, head].map(normalizePlaceName).filter(Boolean))];
}

function matchEntry(hit, section, index) {
  const code = String(hit.country_code || '').toLowerCase();
  if (section === 'countries' && code && index.byCode.has(code)) return index.byCode.get(code);
  const found = new Set();
  for (const key of candidateKeys(hit)) {
    for (const entry of index.byName.get(key) || []) found.add(entry);
  }
  // A result that states its country never matches an entry of another country.
  const entries = [...found].filter((entry) => !code || entry.cc === code);
  return entries.length === 1 ? entries[0] : null;
}

function parseBox(boundingbox) {
  if (!Array.isArray(boundingbox) || boundingbox.length !== 4) return null;
  const [south, north, west, east] = boundingbox.map(Number);
  return [south, north, west, east].every(Number.isFinite) ? { south, north, west, east } : null;
}

/**
 * Whether the capital lies on the place the result describes. A trusted box must contain it
 * (padded by BOX_PADDING_RATIO); an untrusted or missing box (antimeridian, overseas
 * territories) falls back to the extent framing computed around the result's own point.
 */
function capitalIsOnPlace(entry, hit, plan) {
  const box = plan.source === 'box' ? parseBox(hit.boundingbox) : null;
  if (box) {
    const padLat = (box.north - box.south) * BOX_PADDING_RATIO;
    const padLon = (box.east - box.west) * BOX_PADDING_RATIO;
    return entry.lat >= box.south - padLat && entry.lat <= box.north + padLat
      && entry.lon >= box.west - padLon && entry.lon <= box.east + padLon;
  }
  if (!plan.center) return false;
  return distanceM(plan.center.lat, plan.center.lng, entry.lat, entry.lon) <= plan.extentM;
}

/**
 * The capital or main city for a country, province or island result.
 *
 * @param {{name?:string, display_name?:string, country_code?:string, type?:string, addresstype?:string,
 *   boundingbox?:Array<string|number>}} hit The geocode result's place.
 * @param {{kind:string, source:string, center:{lat:number,lng:number}, extentM:number}|null} plan
 *   The `planPlaceFraming` result for the same hit (its kind, box trust and extent).
 * @param {object} table The parsed capitals table.
 * @returns {{lat:number, lon:number, city:string, source:'capital'|'island-main'}|null}
 *   null when the place is not covered, the name is ambiguous, or the guard fails.
 */
export function findCapital(hit, plan, table) {
  if (!hit || !plan || !table) return null;
  const section = sectionFor(hit, plan.kind);
  if (!section) return null;
  const entry = matchEntry(hit, section, indexFor(table)[section]);
  if (!entry || !capitalIsOnPlace(entry, hit, plan)) return null;
  return {
    lat: entry.lat,
    lon: entry.lon,
    city: entry.city,
    source: section === 'islands' ? 'island-main' : 'capital',
  };
}

/** `findCapital` against the bundled table; a table that fails to load leaves the search unchanged. */
export async function capitalForPlace(hit, plan) {
  if (!plan || !sectionFor(hit || {}, plan.kind)) return null;
  try {
    return findCapital(hit, plan, await loadCapitalTable());
  } catch (error) {
    console.warn(`[Search] capital table unavailable, centring on the result: ${error.message}`);
    return null;
  }
}
