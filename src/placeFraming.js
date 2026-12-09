// src/placeFraming.js — how high and at what angle the camera frames a searched place.
//
// A place's EXTENT decides the camera height, not a fixed close-up: an island, a sea
// or a province is looked at from far enough to see all of it, a street corner from
// a few hundred metres. Pure — no Cesium, no DOM — so it is tested in Node against
// real Nominatim responses. Rationale and the measured table: docs/DECISIONS.md.
import { uprightHeading } from './cameraUpright.js';

/** Altitude / box-diagonal ratio: a nadir view of a 16:9 screen needs 1.1-1.7x. */
export const FRAMING_ALTITUDE_FACTOR = 1.5;

/**
 * Per kind: altitude floor and cap, the altitude used when the result has no usable box
 * (`defaultM`), the altitude used when the box cannot be trusted (`fallbackM`), and the
 * camera pitch. Area-sized kinds look straight down, north-up, like every overview flight.
 */
export const KIND_TABLE = Object.freeze({
  'ocean-continent': { floorM: 8_000_000, capM: 14_000_000, defaultM: 10_000_000, fallbackM: 10_000_000, pitchDeg: -90, headingDeg: 0 },
  country: { floorM: 800_000, capM: 9_000_000, defaultM: 4_500_000, fallbackM: 4_500_000, pitchDeg: -90, headingDeg: 0 },
  region: { floorM: 150_000, capM: 3_000_000, defaultM: 600_000, fallbackM: 600_000, pitchDeg: -90, headingDeg: 0 },
  locality: { floorM: 15_000, capM: 150_000, defaultM: 40_000, fallbackM: 40_000, pitchDeg: -90, headingDeg: 0 },
  district: { floorM: 3_000, capM: 15_000, defaultM: 8_000, fallbackM: 8_000, pitchDeg: -50, headingDeg: 0 },
  natural: { floorM: 3_000, capM: 40_000, defaultM: 12_000, fallbackM: 40_000, pitchDeg: -40, headingDeg: 0 },
  poi: { floorM: 300, capM: 1_000, defaultM: 400, fallbackM: 400, pitchDeg: -35, headingDeg: 30 },
});

/** A box with a diagonal under this is a point, not an extent (Nominatim pads points by ~10 m). */
export const MIN_BOX_DIAGONAL_M = 200;
/** Longitude span above which a box is an antimeridian artefact (a country with islands across 180). */
export const MAX_BOX_LONGITUDE_SPAN_DEG = 180;
/**
 * Anchor-to-box-centre distance, as a share of the diagonal, above which a large administrative
 * box is not about the place (Tokyo prefecture 0.40, Hawaii 0.46) and the anchor is framed instead.
 * Nominatim boxes include sea, so provinces sit up to ~0.20 off (Sulawesi Tengah 0.16) and must pass.
 */
export const OFF_CENTRE_RATIO = 0.3;
/** Boxes under this diagonal are never judged off-centre (every city). */
export const OFF_CENTRE_MIN_DIAGONAL_M = 300_000;
/** Width/height ratio assumed when the extent is estimated from the latitude span alone. */
export const ASSUMED_ASPECT = 1.2;

const KM_PER_DEG = 111.32;
const rad = (deg) => (deg * Math.PI) / 180;

const OCEAN_TYPES = new Set(['continent', 'ocean']);
const REGION_TYPES = new Set(['sea', 'state', 'province', 'region', 'island', 'archipelago']);
const LOCALITY_TYPES = new Set(['state_district', 'county', 'municipality', 'city', 'town']);
const DISTRICT_TYPES = new Set([
  'suburb', 'neighbourhood', 'neighborhood', 'quarter', 'borough', 'city_block', 'city_district',
  'village', 'hamlet', 'islet', 'locality', 'postcode',
]);
const NATURAL_CATEGORIES = new Set(['natural', 'water', 'waterway', 'leisure']);
// Streets keep the legacy corridor framing (their boxes are the street's own length).
const LINEAR_CATEGORIES = new Set(['highway', 'railway']);

function kindFromRank(rank) {
  if (!Number.isFinite(rank)) return null;
  if (rank <= 2) return 'ocean-continent';
  if (rank <= 4) return 'country';
  if (rank <= 9) return 'region';
  if (rank <= 16) return 'locality';
  if (rank <= 24) return 'district';
  return 'poi';
}

/**
 * Classify a Nominatim result (jsonv2 `category`, or the older `class`).
 * @param {{category?:string, class?:string, type?:string, addresstype?:string, place_rank?:number|string}} hit
 * @returns {string|null} A KIND_TABLE key, or null for linear features (streets, railways).
 */
export function classifyPlace(hit) {
  const category = String(hit?.category || hit?.class || '').toLowerCase();
  const type = String(hit?.type || '').toLowerCase();
  const addressType = String(hit?.addresstype || '').toLowerCase();
  const rank = Number(hit?.place_rank);

  if (LINEAR_CATEGORIES.has(category)) return null;
  if (OCEAN_TYPES.has(type)) return 'ocean-continent';
  if (type === 'sea') return 'region';
  if (NATURAL_CATEGORIES.has(category) || (category === 'boundary' && type !== 'administrative')) return 'natural';
  if (type === 'country' || addressType === 'country') return 'country';
  if (REGION_TYPES.has(addressType) || REGION_TYPES.has(type)) return 'region';
  if (LOCALITY_TYPES.has(addressType) || LOCALITY_TYPES.has(type)) return 'locality';
  if (DISTRICT_TYPES.has(addressType) || DISTRICT_TYPES.has(type)) return 'district';
  return kindFromRank(rank) ?? 'poi';
}

/** Parse Nominatim's `[south, north, west, east]` strings; null when unusable or a point. */
function measureBox(boundingbox) {
  if (!Array.isArray(boundingbox) || boundingbox.length !== 4) return null;
  const [south, north, west, east] = boundingbox.map(Number);
  if (![south, north, west, east].every(Number.isFinite)) return null;
  const latSpanDeg = north - south;
  const lonSpanDeg = east - west;
  if (latSpanDeg < 0 || lonSpanDeg < 0) return null;
  const centerLat = (south + north) / 2;
  const latSpanM = latSpanDeg * KM_PER_DEG * 1000;
  const lonSpanM = lonSpanDeg * KM_PER_DEG * 1000 * Math.cos(rad(centerLat));
  const diagonalM = Math.hypot(latSpanM, lonSpanM);
  if (diagonalM < MIN_BOX_DIAGONAL_M) return null;
  return { latSpanDeg, lonSpanDeg, latSpanM, diagonalM, centerLat, centerLng: (west + east) / 2 };
}

/** Great-circle distance in metres between two lat/lng points (degrees). */
export function distanceM(lat1, lng1, lat2, lng2) {
  const a = Math.sin(rad(lat2 - lat1) / 2) ** 2
    + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(rad(lng2 - lng1) / 2) ** 2;
  return 6_371_000 * 2 * Math.asin(Math.min(1, Math.sqrt(a)));
}

/** Why a measured box is not about the place, or null when it can be trusted. */
function boxDistrust(box, spec, anchor, explicitOverview) {
  if (box.lonSpanDeg > MAX_BOX_LONGITUDE_SPAN_DEG) return 'antimeridian';
  // A box bigger than the largest sensible view of its kind: overseas territories (Norway's
  // Bouvet, France's Reunion) or a mountain range. Its size says nothing about the place.
  if (box.diagonalM > spec.capM) return 'oversized';
  if (!explicitOverview && box.diagonalM > OFF_CENTRE_MIN_DIAGONAL_M && anchor) {
    const offset = distanceM(anchor.lat, anchor.lng, box.centerLat, box.centerLng);
    if (offset > box.diagonalM * OFF_CENTRE_RATIO) return 'off-centre';
  }
  return null;
}

/**
 * Plan the camera pose for a geocoded place from its extent.
 *
 * A trusted box gives altitude = FRAMING_ALTITUDE_FACTOR x diagonal, clamped to the kind's
 * floor/cap, centred on the box. A missing or point-sized box gives the kind's default. An
 * untrusted box (see `boxDistrust`) is replaced by an estimate from its latitude span
 * (assumed aspect ASSUMED_ASPECT), never above the kind's `fallbackM`, centred on the
 * result's own point; that keeps New Zealand, Norway, France and the United States from
 * framing the planet.
 *
 * @param {{category?:string, class?:string, type?:string, addresstype?:string,
 *   place_rank?:number|string, boundingbox?:Array<string|number>, lat:number|string, lon:number|string}} hit
 * @param {{explicitOverview?: boolean}} [options] An explicit "overview of X" skips the off-centre test.
 * @returns {null | {kind:string, altitudeM:number, rangeM:number, pitchDeg:number, headingRad:number,
 *   center:{lat:number,lng:number}, extentM:number, source:'box'|'default'|'estimate', distrust:string|null}}
 *   null when the result is a linear feature the caller frames its own way.
 */
export function planPlaceFraming(hit, { explicitOverview = false } = {}) {
  const kind = classifyPlace(hit);
  if (!kind) return null;
  const spec = KIND_TABLE[kind];
  const anchor = Number.isFinite(Number(hit?.lat)) && Number.isFinite(Number(hit?.lon))
    ? { lat: Number(hit.lat), lng: Number(hit.lon) }
    : null;
  const box = measureBox(hit?.boundingbox);
  const clamp = (m) => Math.min(spec.capM, Math.max(spec.floorM, m));

  let altitudeM = spec.defaultM;
  let extentM = spec.defaultM / FRAMING_ALTITUDE_FACTOR;
  let center = anchor;
  let source = 'default';
  let distrust = null;
  if (box) {
    distrust = boxDistrust(box, spec, anchor, explicitOverview);
    if (!distrust) {
      altitudeM = clamp(FRAMING_ALTITUDE_FACTOR * box.diagonalM);
      extentM = box.diagonalM;
      center = { lat: box.centerLat, lng: box.centerLng };
      source = 'box';
    } else {
      const estimate = FRAMING_ALTITUDE_FACTOR * box.latSpanM * Math.hypot(1, ASSUMED_ASPECT);
      altitudeM = clamp(Math.min(estimate, spec.fallbackM));
      extentM = altitudeM / FRAMING_ALTITUDE_FACTOR;
      center = anchor || { lat: box.centerLat, lng: box.centerLng };
      source = 'estimate';
    }
  }
  if (!center) return null;

  const pitchRad = rad(spec.pitchDeg);
  return {
    kind,
    altitudeM: Math.round(altitudeM),
    rangeM: Math.round(altitudeM / Math.sin(-pitchRad)),
    pitchDeg: spec.pitchDeg,
    headingRad: uprightHeading(rad(spec.headingDeg)),
    center,
    extentM: Math.round(extentM),
    source,
    distrust,
  };
}
