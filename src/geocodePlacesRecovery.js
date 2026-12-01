// Decides whether a view-biased Google Places hit may replace a geocode result.
//
// searchAndFlyTo asks Places for the query near the screen centre when the
// geocode landed more than 50 km away ("the Capitol" over Austin geocodes to
// Washington). The old rule took the top hit whenever it was within 8 km, so
// with the camera on Denpasar, "Singaraja" became a shop or a street named
// "Singaraja" in Denpasar. A hit is now accepted only when its NAME carries the
// query's place words as whole tokens and its TYPES say it is a place, area or
// landmark — never a business, a street or an address. See docs/DECISIONS.md.
//
// Pure: no DOM, no fetch, no imports.

/** Places types that make a hit a place or area (Places API (New) Table A/B). */
export const PLACES_AREA_TYPES = Object.freeze([
  'locality', 'postal_town', 'sublocality', 'sublocality_level_1', 'sublocality_level_2',
  'neighborhood', 'colloquial_area', 'natural_feature', 'country',
  'administrative_area_level_1', 'administrative_area_level_2', 'administrative_area_level_3',
  'administrative_area_level_4', 'administrative_area_level_5',
]);

/** Landmark types: a `point_of_interest` counts only when it also has one of these. */
export const PLACES_LANDMARK_TYPES = Object.freeze([
  'tourist_attraction', 'historical_landmark', 'historical_place', 'monument', 'cultural_landmark',
  'sculpture', 'museum', 'park', 'national_park', 'state_park', 'stadium', 'airport', 'city_hall',
  'bridge',
]);

/** Business / address types that veto a hit even when a landmark type is also present. */
export const PLACES_BUSINESS_TYPES = Object.freeze([
  'store', 'lodging', 'hotel', 'motel', 'restaurant', 'food', 'cafe', 'bar', 'meal_takeaway',
  'meal_delivery', 'supermarket', 'shopping_mall', 'gas_station', 'parking', 'car_dealer', 'bank',
  'route', 'street_address', 'premise', 'subpremise', 'intersection', 'plus_code',
]);
const BUSINESS_SUFFIXES = ['_store', '_restaurant', '_shop'];

/** Words that name the KIND of place, not the place: "Kota Singaraja" is Singaraja. */
const ADMIN_WORDS = new Set(['kota', 'kabupaten', 'kab', 'city', 'regency', 'the', 'of']);

/** Every `reason` the recovery can report (logged as `resolveReason`). */
export const PLACES_RECOVERY_REASONS = Object.freeze([
  'places-recovery-accepted',
  'places-recovery-rejected-name',
  'places-recovery-rejected-type',
  'places-recovery-rejected-distance',
  'places-recovery-no-hit',
]);

/**
 * Lowercase, diacritic-free word list with admin words dropped.
 * @param {unknown} text
 * @returns {string[]}
 */
export function placeNameTokens(text) {
  return String(text ?? '')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, ' ')
    .split(' ')
    .filter((word) => word && !ADMIN_WORDS.has(word));
}

/**
 * Whether a Places name carries the query's leading place (its first
 * comma-separated segment) as a run of whole words. "Toko Singaraja" carries
 * "Singaraja"; "Singarajaku" does not.
 * @param {string} query
 * @param {string|null} name
 * @returns {boolean}
 */
export function placesNameMatches(query, name) {
  const head = placeNameTokens(String(query ?? '').split(',')[0]);
  const words = placeNameTokens(name);
  if (head.length === 0 || words.length < head.length) return false;
  for (let start = 0; start + head.length <= words.length; start += 1) {
    if (head.every((word, offset) => words[start + offset] === word)) return true;
  }
  return false;
}

function isBusinessType(type) {
  return PLACES_BUSINESS_TYPES.includes(type) || BUSINESS_SUFFIXES.some((suffix) => type.endsWith(suffix));
}

/**
 * Whether a Places hit's types say it is a place, an area or a landmark.
 * @param {string[]} types
 * @returns {boolean}
 */
export function placesTypeIsPlace(types) {
  const list = Array.isArray(types) ? types.map((type) => String(type)) : [];
  if (list.some(isBusinessType)) return false;
  return list.some((type) => PLACES_AREA_TYPES.includes(type) || PLACES_LANDMARK_TYPES.includes(type));
}

/**
 * Decide one Places hit: the name check runs first, then the type check.
 * @param {string} query The searched text.
 * @param {{label?: string|null, name?: string|null, types?: string[]}} hit
 * @returns {{accept: boolean, reason: string}}
 */
export function acceptPlacesRecovery(query, hit) {
  if (!placesNameMatches(query, hit?.label ?? hit?.name ?? null)) {
    return { accept: false, reason: 'places-recovery-rejected-name' };
  }
  if (!placesTypeIsPlace(hit?.types)) return { accept: false, reason: 'places-recovery-rejected-type' };
  return { accept: true, reason: 'places-recovery-accepted' };
}

/**
 * Pick the first acceptable hit within the trust distance. When none is
 * acceptable, the reason is the one that rejected the closest-ranked hit in range.
 * @param {string} query
 * @param {Array<{distanceM: number}>|null} hits Places hits in ranking order.
 * @param {number} maxDistanceM
 * @returns {{hit: object|null, reason: string}}
 */
export function pickPlacesRecovery(query, hits, maxDistanceM) {
  const list = Array.isArray(hits) ? hits.filter(Boolean) : [];
  if (list.length === 0) return { hit: null, reason: 'places-recovery-no-hit' };
  const inRange = list.filter((hit) => Number.isFinite(hit.distanceM) && hit.distanceM <= maxDistanceM);
  if (inRange.length === 0) return { hit: null, reason: 'places-recovery-rejected-distance' };
  let firstRejection = null;
  for (const hit of inRange) {
    const decision = acceptPlacesRecovery(query, hit);
    if (decision.accept) return { hit, reason: decision.reason };
    firstRejection ??= decision.reason;
  }
  return { hit: null, reason: firstRejection };
}
