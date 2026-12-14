// src/geocodeProvider.js — forward-geocode provider switch (2026-09).
//
// Google Maps Geocoding requires a billing-enabled Cloud project (credit
// card). Nominatim (OpenStreetMap) needs no key at all. This module is the
// single switch point between them: `forwardGeocode()` is the only export
// consumed by callers (src/locations.js's searchAndFlyTo, src/voice/
// gevActions.js's resolveRadioLocation) — set GEOCODE_PROVIDER=google (with
// GOOGLE_MAPS_API_KEY configured on the server) to flip back; every
// downstream consumer keeps working unmodified because both providers are normalized to the same
// { lat, lng, label, types, viewport } shape, with `types` translated into
// the Google vocabulary that src/locations.js's geocodeNavigationMode()/
// placeFramingViewport()/regionFramingPlan() already understand.
//
// NOTE ON `import.meta.env`: under the actual test runtime (plain Node, via
// scripts/run-unit-tests.mjs) `import.meta.env` is `undefined` — every read
// below short-circuits on `window.__X__ ||` first (or guards with `typeof`).

import { aliasGeocodeQuery } from './geocodeQueryAlias.js';
import * as Cesium from 'cesium';
import { needsUnbiasedCheck, pickGeocodeCandidate, queryVariant } from './geocodeCandidatePick.js';
import { googleForwardGeocodeUrl, googleMapsProxyAvailable } from './googleGeocodeClient.js';
import { selectGeocodeProvider } from './geocodeProviderSelect.js';
import { PremiumRequiredError, premiumSearchAllowed } from './geocodePremium.js';

/**
 * Which provider answers forwardGeocode(). Defaults to Nominatim (no key
 * required). This default is the common case (tests rarely override it), so
 * the `import.meta.env` read needs an explicit `typeof` guard rather than relying on a stubbed
 * `window.__X__` short-circuit: under the plain-Node test runtime,
 * `import.meta.env` itself is `undefined`, and `undefined.GEOCODE_PROVIDER`
 * throws rather than evaluating to `undefined`.
 */
function activeProvider() {
  const envValue = typeof import.meta.env !== 'undefined' ? import.meta.env.GEOCODE_PROVIDER : undefined;
  return selectGeocodeProvider({ requested: window.__GEOCODE_PROVIDER__ || envValue, googleAvailable: googleMapsProxyAvailable(), premium: premiumSearchAllowed() });
}

/**
 * Which provider forwardGeocode() will use right now — exported so callers
 * can gate provider-specific side effects (e.g. attribution credits) on the
 * actual provider, without duplicating the env/window read.
 * @returns {'google'|'nominatim'|'none'} 'none' while the account lacks `premium`.
 */
export function activeGeocodeProvider() {
  return activeProvider();
}

/**
 * Current camera view rectangle in plain degrees — provider-agnostic input to
 * a geocode viewport bias. Each provider formats this its own way (Google's
 * `bounds=lat,lng|lat,lng`, Nominatim's `viewbox=lon,lat,lon,lat`), so this
 * helper stays a plain data shape rather than a pre-formatted string. Kept
 * local (not imported from annotationResolver.js's `viewportBias`) so this
 * module has no dependency on the annotation subsystem.
 */
export function viewerRectDegrees(viewer) {
  try {
    const rect = viewer?.camera?.computeViewRectangle?.();
    if (!rect) return null;
    const south = Cesium.Math.toDegrees(rect.south);
    const west = Cesium.Math.toDegrees(rect.west);
    const north = Cesium.Math.toDegrees(rect.north);
    const east = Cesium.Math.toDegrees(rect.east);
    if (![south, west, north, east].every(Number.isFinite)) return null;
    return { south, west, north, east };
  } catch {
    return null;
  }
}

/**
 * Geocode a place name with Google's Geocoding API — kept as the
 * `GEOCODE_PROVIDER=google` reversion path. Goes through the same-origin
 * `/api/google/geocode` proxy, which adds the key server-side. Only selected
 * while that proxy can answer for this account (`selectGeocodeProvider`).
 */
async function geocodeWithGoogle(query, { viewportBias, signal } = {}) {
  let bounds = null;
  if (viewportBias) {
    const { south, west, north, east } = viewportBias;
    bounds = `${south.toFixed(4)},${west.toFixed(4)}|${north.toFixed(4)},${east.toFixed(4)}`;
  }
  const response = await fetch(googleForwardGeocodeUrl(query, bounds), { signal });
  let data;
  try {
    data = await response.json();
  } catch (error) {
    throw new GeocodeUpstreamError(`unreadable response (HTTP ${response.status})`, error);
  }
  if (!['OK', 'ZERO_RESULTS'].includes(data?.status)) {
    throw new GeocodeUpstreamError(`Google status ${data?.status ?? `HTTP ${response.status}`}`);
  }
  const result = (data.status === 'OK' && data.results?.length) ? data.results[0] : null;
  if (!result) return null;
  return {
    lat: result.geometry.location.lat,
    lng: result.geometry.location.lng,
    label: result.formatted_address || query,
    types: result.types || [],
    viewport: result.geometry.bounds || result.geometry.viewport || null,
  };
}

/**
 * Map a Nominatim result's `addresstype`/`class`/`place_rank` to the Google
 * `types[]` vocabulary that geocodeNavigationMode() already switches on.
 * Only needs to be right enough to select the correct navigation-mode
 * bucket — it does not reproduce Google's full taxonomy.
 *
 * Rank reference (nominatim.org/release-docs/latest/customize/Ranking/):
 * country=4, state/region=5-9, county=10-12, city/town/village=13-16,
 * suburb/neighbourhood=17-24, street=26-27, POI/building=30.
 */
export function nominatimTypesToGoogle(hit) {
  const rank = Number(hit?.place_rank);
  const addressType = String(hit?.addresstype || '').toLowerCase();
  // `format=jsonv2` (what the proxy requests) names it `category`; `class` is the v1 spelling.
  const cls = String(hit?.category || hit?.class || '').toLowerCase();

  const type = String(hit?.type || '').toLowerCase();

  // Class and type come before the rank buckets: an island is rank 17 and a peak or lake
  // 18-20, which the rank rules below would call a neighbourhood and frame at 250 m.
  if (cls === 'highway') return ['route'];
  if (['continent', 'ocean'].includes(type)) return ['country'];
  if (['island', 'archipelago', 'sea'].includes(type) || ['island', 'archipelago'].includes(addressType)) {
    return ['administrative_area_level_1'];
  }
  if (['leisure', 'natural', 'water', 'waterway'].includes(cls)) return ['park'];

  if (rank === 4 || addressType === 'country') return ['country'];
  if (rank >= 5 && rank <= 9) return ['administrative_area_level_1'];
  if (rank >= 10 && rank <= 12) return ['administrative_area_level_2'];
  if ((rank >= 13 && rank <= 16) || ['city', 'town', 'village'].includes(addressType)) {
    return ['locality'];
  }
  if ((rank >= 17 && rank <= 24) || ['suburb', 'neighbourhood'].includes(addressType)) {
    return ['neighborhood'];
  }
  if (['university', 'airport', 'stadium'].includes(addressType)) return ['park'];
  return [];
}

/** Nominatim's `[min_lat, max_lat, min_lon, max_lon]` string array → the
 *  {southwest,northeast} shape flyToViewportBounds/viewportMetrics expect. */
export function nominatimBoundingBoxToViewport(boundingbox) {
  if (!Array.isArray(boundingbox) || boundingbox.length !== 4) return null;
  const [minLat, maxLat, minLon, maxLon] = boundingbox.map(Number);
  if (![minLat, maxLat, minLon, maxLon].every(Number.isFinite)) return null;
  return {
    southwest: { lat: minLat, lng: minLon },
    northeast: { lat: maxLat, lng: maxLon },
  };
}

/** How long one search request may take before it counts as failed (the proxy
 *  queues behind other Nominatim calls, so this is generous). */
const GEOCODE_REQUEST_TIMEOUT_MS = 15000;

/**
 * The search itself failed (upstream error, timeout, network) — as opposed to
 * a search that ran and found nothing, which resolves to `null`. `reason` is
 * always 'upstream'. The message names the failure but never the query.
 */
export class GeocodeUpstreamError extends Error {
  constructor(detail, cause) {
    super(`Geocode search failed: ${detail}`, cause ? { cause } : undefined);
    this.name = 'GeocodeUpstreamError';
    this.reason = 'upstream';
  }
}

/** @param {unknown} error @returns {boolean} */
export function isGeocodeUpstreamError(error) {
  return error instanceof GeocodeUpstreamError;
}

/** All hits (up to the proxy's limit) for one Nominatim request; throws GeocodeUpstreamError on failure. */
async function fetchNominatimHits(params, signal) {
  const timeout = AbortSignal.timeout(GEOCODE_REQUEST_TIMEOUT_MS);
  const combined = signal ? AbortSignal.any([signal, timeout]) : timeout;
  let response;
  try {
    response = await fetch(`/api/nominatim/search?${params}`, { signal: combined });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new GeocodeUpstreamError(timeout.aborted ? 'timeout' : 'network error', error);
  }
  if (!response.ok) throw new GeocodeUpstreamError(`HTTP ${response.status}`);
  let results;
  try {
    results = await response.json();
  } catch (error) {
    throw new GeocodeUpstreamError('unreadable response', error);
  }
  if (!Array.isArray(results)) throw new GeocodeUpstreamError('unexpected response');
  return results;
}

/** Cross-check hits for a query without the view bias; a failure only loses the
 *  cross-check (flagged), so the biased hits still stand. */
async function fetchUnbiasedHits(query, signal) {
  try {
    return { hits: await fetchNominatimHits(new URLSearchParams({ q: query }), signal), failed: false };
  } catch (error) {
    if (signal?.aborted || !isGeocodeUpstreamError(error)) throw error;
    return { hits: [], failed: true };
  }
}

/** Hits in order, each place once (the same place can come back from several lookups). */
function dedupeHits(hits) {
  const seen = new Set();
  return hits.filter((hit) => {
    const key = hit?.place_id ?? `${hit?.osm_type}/${hit?.osm_id}/${hit?.lat}/${hit?.lon}/${hit?.display_name}`;
    if (!hit || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/**
 * Geocode a place name via the server-side Nominatim proxy (/api/nominatim/
 * search — see src/data/nominatimSearchProxy.mjs, which owns the
 * required User-Agent header, the language and the ≥1100ms request spacing
 * Nominatim's usage policy requires). No API key needed. Resolves to `null`
 * when nothing matched; throws GeocodeUpstreamError when the search failed.
 */
async function geocodeWithNominatim(query, { viewportBias, signal } = {}) {
  const params = new URLSearchParams({ q: query });
  if (viewportBias) {
    const { south, west, north, east } = viewportBias;
    // Nominatim's viewbox is lon,lat,lon,lat (top-left, bottom-right) and is a
    // ranking bias only unless bounded=1 is set — we deliberately leave it
    // unbounded so a real match outside the current view is not excluded,
    // mirroring Google's `bounds` being a bias too.
    params.set('viewbox', `${west},${north},${east},${south}`);
  }
  const biased = await fetchNominatimHits(params, signal);
  // The bias can crown a tiny namesake over the place anyone means ("kupang"
  // from Jakarta → a street, "Papua" → Papua New Guinea), and filler words can
  // hide it ("Pulau Sulawesi"). Cross-check with the unbiased hits and with the
  // query minus its filler words, then pick by name.
  const variant = queryVariant(query);
  const checks = [];
  if (viewportBias && (biased.length === 0 || needsUnbiasedCheck(biased[0], query))) {
    checks.push(fetchUnbiasedHits(query, signal));
  }
  if (variant) checks.push(fetchUnbiasedHits(variant, signal));
  const extra = await Promise.all(checks);
  const hits = dedupeHits([...biased, ...extra.flatMap(({ hits: more }) => more)]);
  const hit = pickGeocodeCandidate(hits, query);
  if (!hit) {
    if (extra.some(({ failed }) => failed)) throw new GeocodeUpstreamError('cross-check lookup failed');
    return null;
  }
  const lat = Number(hit.lat);
  const lng = Number(hit.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  return {
    lat,
    lng,
    label: hit.display_name || query,
    types: nominatimTypesToGoogle(hit),
    viewport: nominatimBoundingBoxToViewport(hit.boundingbox),
    // The raw classification and box: placeFraming sizes the camera from the place's extent.
    // name, display_name and country_code let placeCapitals match a country, province or island.
    place: {
      name: hit.name,
      display_name: hit.display_name,
      country_code: hit.address?.country_code,
      category: hit.category ?? hit.class,
      type: hit.type,
      addresstype: hit.addresstype,
      place_rank: hit.place_rank,
      boundingbox: hit.boundingbox,
    },
  };
}

/**
 * Forward-geocode a place name through whichever provider is active
 * (GEOCODE_PROVIDER, default 'nominatim'). Returns
 * `{ lat, lng, label, types, viewport }` — the same shape either provider
 * would have produced under the pre-existing Google-only code — or `null`
 * when nothing matched. Throws PremiumRequiredError, before any request, when
 * the account lacks the `premium` toggle.
 *
 * @param {string} query
 * @param {{viewportBias?: {south:number,west:number,north:number,east:number}|null, signal?: AbortSignal}} [options]
 */
export async function forwardGeocode(query, options = {}) {
  const provider = activeProvider();
  if (provider === 'none') throw new PremiumRequiredError();
  const geocode = provider === 'google' ? geocodeWithGoogle : geocodeWithNominatim;
  // "benua asia" -> "Asia"; if the English wording finds nothing, the typed text still gets its try.
  const alias = aliasGeocodeQuery(query);
  if (alias) {
    const found = await geocode(alias, options);
    if (found) return found;
  }
  return geocode(query, options);
}
