// src/voice/gevLocationIntent.js
/**
 * Decides which destination a voice navigation request means: a curated city
 * preset, explicit coordinates, or a plain place query.
 *
 * Why this exists: the voice model fills every tool argument (the Responses
 * backend normalizes our function schemas to strict mode, which makes every
 * property required), so a request for Singaraja arrived as
 * `{query: "Singaraja, Buleleng, Bali", latitude/longitude at Singaraja,
 * locationId: "denpasar"}`. The old code read `locationId` first and flew to
 * Denpasar. A preset ID is now only a HINT: it is used when everything else in
 * the request agrees with it, and ignored otherwise.
 *
 * Decision table (first matching row wins):
 *
 * | locationId | query                  | coordinates            | branch      | reason                  |
 * |------------|------------------------|------------------------|-------------|-------------------------|
 * | preset P   | names P                | none, or ≤ 30 km of P  | preset P    | query-matches-preset    |
 * | preset P   | none                   | ≤ 30 km of P           | preset P    | coordinates-near-preset |
 * | preset P   | none                   | none                   | preset P    | preset-only             |
 * | any        | exactly preset Q       | none, or ≤ 30 km of Q  | preset Q    | query-names-preset      |
 * | any        | any                    | valid                  | coordinates | preset-mismatch / coordinates |
 * | any        | non-empty              | none                   | query       | preset-mismatch / place-query |
 * | none       | none                   | none                   | none        | missing-target          |
 *
 * "Names P" means the whole query, or its first comma-separated segment
 * ("Surabaya, Indonesia"), normalizes to P through the shared alias table. A
 * query on its own resolves to a preset only on a whole-query match, as before
 * ("Austin, Texas" still geocodes). The `query` branch is split by the caller
 * into the curated-POI match and the geocoder, in that order. A `coordinates`
 * branch that also carries a query is geocoded first when
 * `shouldGeocodeCoordinateQuery` says so, and keeps the coordinates only when
 * the geocode fails or lands more than 30 km from them.
 *
 * Pure — no DOM, no Cesium, no imports. The preset table and the ID
 * normalizer are injected so tests can drive it directly.
 *
 * @module voice/gevLocationIntent
 */

/** Coordinates within this distance of a preset's center count as "that city". See docs/DECISIONS.md. */
export const PRESET_AGREEMENT_RADIUS_KM = 30;

const EARTH_RADIUS_KM = 6371;

/** Every `branch` value `resolveLocationIntent` can return. */
export const LOCATION_INTENT_BRANCHES = ['preset', 'coordinates', 'query', 'none'];

/** Every `reason` value `resolveLocationIntent` can return. */
export const LOCATION_INTENT_REASONS = [
  'query-matches-preset',
  'coordinates-near-preset',
  'preset-only',
  'query-names-preset',
  'preset-mismatch',
  'coordinates',
  'place-query',
  'missing-target',
];

/** A geocode within this distance of the model's coordinates confirms them. See docs/DECISIONS.md. */
export const COORDINATE_AGREEMENT_RADIUS_KM = 30;

/** Every `reason` `coordinateQueryOutcome` can return. */
export const COORDINATE_QUERY_REASONS = ['coordinates-confirmed-by-geocode', 'geocode-disagreed', 'geocode-failed'];

/**
 * Whether a `coordinates` intent that also names a place should be geocoded
 * first. Only the geocoder knows a place's extent (viewport and type), so
 * "Singaraja" + coordinates frames the whole town instead of a 250 m close-up.
 * A close view or an honored range keeps the coordinate flight.
 *
 * | branch      | query     | viewMode  | honored rangeM | geocode first? |
 * |-------------|-----------|-----------|----------------|----------------|
 * | coordinates | non-empty | not close | none           | yes            |
 * | coordinates | non-empty | close     | any            | no             |
 * | coordinates | any       | any       | set            | no             |
 * | coordinates | empty     | any       | any            | no             |
 *
 * @param {{branch: string, query: string}} intent `resolveLocationIntent` output.
 * @param {{viewMode?: string|null, rangeM?: number|null}} request
 * @returns {boolean}
 */
export function shouldGeocodeCoordinateQuery(intent, { viewMode = null, rangeM = null } = {}) {
  return intent?.branch === 'coordinates' && Boolean(intent.query) && viewMode !== 'close' && !rangeM;
}

/**
 * How a geocode-first attempt for a `coordinates` intent ended.
 * @param {{rejected?: boolean}|null} destination `searchAndFlyTo` result.
 * @returns {{useGeocode: boolean, reason: string}}
 */
export function coordinateQueryOutcome(destination) {
  if (destination?.rejected) return { useGeocode: false, reason: 'geocode-disagreed' };
  if (!destination) return { useGeocode: false, reason: 'geocode-failed' };
  return { useGeocode: true, reason: 'coordinates-confirmed-by-geocode' };
}

/**
 * Whether a geocoded point confirms the model's coordinates.
 * @param {{lat: number, lon: number}} coordinates
 * @param {{lat: number, lon: number}} point
 * @param {number} [radiusKm]
 * @returns {boolean}
 */
export function geocodeAgreesWithCoordinates(coordinates, point, radiusKm = COORDINATE_AGREEMENT_RADIUS_KM) {
  if (!Number.isFinite(point?.lat) || !Number.isFinite(point?.lon)) return false;
  return distanceKm(coordinates, point) <= radiusKm;
}

/**
 * Center of a city preset: the middle of its `viewBounds` (the extent the
 * city overview frames), else its first POI.
 * @param {object|null|undefined} preset A CITY_POIS entry.
 * @returns {{lat: number, lon: number}|null}
 */
export function presetCenter(preset) {
  const bounds = preset?.viewBounds;
  if (bounds?.southwest && bounds?.northeast) {
    return {
      lat: (bounds.southwest.lat + bounds.northeast.lat) / 2,
      lon: (bounds.southwest.lng + bounds.northeast.lng) / 2,
    };
  }
  const poi = preset?.pois?.[0];
  return poi && Number.isFinite(poi.lat) && Number.isFinite(poi.lon) ? { lat: poi.lat, lon: poi.lon } : null;
}

/**
 * Great-circle distance in kilometres.
 * @param {{lat: number, lon: number}} a
 * @param {{lat: number, lon: number}} b
 * @returns {number}
 */
export function distanceKm(a, b) {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLon = (b.lon - a.lon) * rad;
  const h = Math.sin(dLat / 2) ** 2
    + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

function coordinateValue(value) {
  // null/'' must read as "absent": Number(null) is 0, which would fly to 0°,0°.
  if (value == null || value === '' || typeof value === 'boolean') return null;
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : null;
}

/**
 * The request's coordinate pair, or null when either half is missing,
 * non-numeric, or out of WGS84 range.
 * @param {object} args Tool arguments with `latitude` / `longitude`.
 * @returns {{lat: number, lon: number}|null}
 */
export function requestCoordinates(args = {}) {
  const lat = coordinateValue(args.latitude);
  const lon = coordinateValue(args.longitude);
  if (lat == null || lon == null) return null;
  if (lat < -90 || lat > 90 || lon < -180 || lon > 180) return null;
  return { lat, lon };
}

/**
 * Resolve a navigation request to one destination branch.
 * @param {object} args Tool arguments: `locationId`, `query`, `latitude`, `longitude`.
 * @param {object} deps
 * @param {Record<string, object>} deps.presets City preset table (CITY_POIS).
 * @param {(value: unknown) => string|null} deps.normalizeId Preset ID/alias normalizer.
 * @param {number} [deps.radiusKm] Agreement radius; defaults to PRESET_AGREEMENT_RADIUS_KM.
 * @returns {{branch: string, reason: string, locationId?: string, coordinates?: {lat: number, lon: number}, query: string, ignoredLocationId: string|null}}
 */
export function resolveLocationIntent(args = {}, { presets, normalizeId, radiusKm = PRESET_AGREEMENT_RADIUS_KM }) {
  const query = typeof args.query === 'string' ? args.query.trim() : '';
  const coordinates = requestCoordinates(args);
  const rawId = typeof args.locationId === 'string' ? args.locationId : '';
  const candidate = rawId ? normalizeId(rawId) : null;
  const presetId = candidate && presets[candidate] ? candidate : null;

  const nearPreset = (id) => {
    if (!coordinates) return true;
    const center = presetCenter(presets[id]);
    return Boolean(center) && distanceKm(coordinates, center) <= radiusKm;
  };
  const wholeQueryId = query ? normalizeId(query) : null;
  const headQueryId = query ? normalizeId(query.split(',')[0]) : null;

  if (presetId && nearPreset(presetId)) {
    if (query && (wholeQueryId === presetId || headQueryId === presetId)) {
      return { branch: 'preset', reason: 'query-matches-preset', locationId: presetId, query, ignoredLocationId: null };
    }
    if (!query) {
      return {
        branch: 'preset',
        reason: coordinates ? 'coordinates-near-preset' : 'preset-only',
        locationId: presetId,
        query,
        ignoredLocationId: null,
      };
    }
  }

  // Past this point a provided preset ID was not used (the query-names row can
  // only fire for a different preset: the same one would have matched above).
  const ignoredLocationId = presetId;
  if (wholeQueryId && presets[wholeQueryId] && nearPreset(wholeQueryId)) {
    return { branch: 'preset', reason: 'query-names-preset', locationId: wholeQueryId, query, ignoredLocationId };
  }
  if (coordinates) {
    return { branch: 'coordinates', reason: presetId ? 'preset-mismatch' : 'coordinates', coordinates, query, ignoredLocationId };
  }
  if (query) {
    return { branch: 'query', reason: presetId ? 'preset-mismatch' : 'place-query', query, ignoredLocationId };
  }
  // Only an empty request lands here: a preset ID alone matches `preset-only`,
  // and any coordinates or query match a row above.
  return { branch: 'none', reason: 'missing-target', query, ignoredLocationId };
}
