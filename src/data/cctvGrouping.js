// Pure group keys (corridor/city) and geometry helpers for the CCTV layer. No Cesium, no layer state.

const TOLL_NAME = /^\s*tol\s+(.+?)\s+km\s*\d/i;
const OTHER_LABEL = 'Other';
const KM_PER_DEG = 111.32;

function collapse(text) {
  return String(text ?? '').replace(/\s+/g, ' ').trim();
}

function wrapLon(lon) {
  return ((((lon + 180) % 360) + 360) % 360) - 180;
}

/** Upper-case words stay as written; others become Capitalized. */
function tidyWords(text) {
  return collapse(text).split(' ').map((word) => (
    word === word.toUpperCase() ? word : word.charAt(0).toUpperCase() + word.slice(1).toLowerCase()
  )).join(' ');
}

/**
 * Group a camera belongs to. Toll cameras ("Tol <Corridor> KM n+m ...") group by
 * corridor; the rest by cityId, then city, then a 1 degree "Other" grid cell.
 * Always returns a group, so no camera is left without one.
 * @param {{name?: string, city?: string, cityId?: string, lat?: number, lon?: number}} camera
 * @returns {{key: string, label: string, kind: 'corridor'|'city'}}
 */
export function cctvGroupKey(camera) {
  const toll = TOLL_NAME.exec(String(camera?.name ?? ''));
  if (toll) {
    const corridor = collapse(toll[1]);
    return { key: `corridor:${corridor.toLowerCase()}`, label: `Tol ${tidyWords(corridor)}`, kind: 'corridor' };
  }
  const cityId = collapse(camera?.cityId).toLowerCase();
  const city = collapse(camera?.city);
  if (cityId || city) {
    return { key: `city:${cityId || city.toLowerCase()}`, label: tidyWords(city || cityId), kind: 'city' };
  }
  const lat = Number(camera?.lat);
  const lon = Number(camera?.lon);
  const cell = Number.isFinite(lat) && Number.isFinite(lon) ? `${Math.floor(lat)}:${Math.floor(lon)}` : 'unknown';
  return { key: `other:${cell}`, label: OTHER_LABEL, kind: 'city' };
}

/**
 * Smallest arc covering the longitudes, safe across the antimeridian.
 * @param {number[]} lons
 * @returns {{west: number, span: number, mid: number}} west/mid in [-180, 180), span in degrees.
 */
export function lonArc(lons) {
  const sorted = lons.map(wrapLon).sort((a, b) => a - b);
  let gap = -1;
  let after = 0;
  for (let i = 0; i < sorted.length; i += 1) {
    const next = i + 1 < sorted.length ? sorted[i + 1] : sorted[0] + 360;
    if (next - sorted[i] > gap) {
      gap = next - sorted[i];
      after = (i + 1) % sorted.length;
    }
  }
  const span = sorted.length > 1 ? 360 - gap : 0;
  const west = sorted[after];
  return { west, span, mid: wrapLon(west + span / 2) };
}

/**
 * Ground extent of a box in km.
 * @param {{south: number, north: number, span: number}} box
 * @returns {{heightKm: number, widthKm: number}}
 */
export function bboxExtentKm(box) {
  const midLat = (box.south + box.north) / 2;
  return {
    heightKm: (box.north - box.south) * KM_PER_DEG,
    widthKm: box.span * KM_PER_DEG * Math.cos((midLat * Math.PI) / 180),
  };
}
