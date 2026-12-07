// Pure group keys and group index for the CCTV layer. No Cesium, no layer state.

import { CCTV_GROUP_HOVER_NAMES } from './cctvConstants.js';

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
 * The member nearest to a point (equirectangular distance, antimeridian-safe).
 * A corridor is long and curved, so its centroid can lie far from every camera;
 * the pin's tip sits on this real member instead. The first of equals wins.
 * @param {Array<{lat: number, lon: number}>} members
 * @param {{lat: number, lon: number}} point
 * @returns {{lat: number, lon: number}}
 */
export function nearestMember(members, point) {
  const cosLat = Math.cos((point.lat * Math.PI) / 180);
  let best = members[0];
  let bestDistance = Infinity;
  for (const member of members) {
    const dLon = wrapLon(member.lon - point.lon) * cosLat;
    const distance = dLon * dLon + (member.lat - point.lat) ** 2;
    if (distance < bestDistance) {
      best = member;
      bestDistance = distance;
    }
  }
  return { lat: best.lat, lon: best.lon };
}

/**
 * Builds the group index of a catalog (every camera is in exactly one group).
 * @param {Array<{id: string, name?: string, lat: number, lon: number}>} cameras
 * @returns {Array<{key: string, label: string, kind: string, count: number, ids: string[], names: string[],
 *   centroid: {lat: number, lon: number}, anchor: {lat: number, lon: number}, bbox: {south: number, north: number, west: number, span: number}}>}
 *   Largest group first. `bbox.west + bbox.span` may pass the antimeridian.
 */
export function buildGroupIndex(cameras) {
  const byKey = new Map();
  for (const camera of cameras) {
    const group = cctvGroupKey(camera);
    let entry = byKey.get(group.key);
    if (!entry) {
      entry = { ...group, ids: [], names: [], lats: [], lons: [], members: [] };
      byKey.set(group.key, entry);
    }
    entry.ids.push(camera.id);
    if (entry.names.length < CCTV_GROUP_HOVER_NAMES) entry.names.push(collapse(camera.name) || camera.id);
    if (Number.isFinite(camera.lat) && Number.isFinite(camera.lon)) {
      entry.lats.push(camera.lat);
      entry.lons.push(camera.lon);
      entry.members.push({ lat: camera.lat, lon: camera.lon });
    }
  }
  const groups = [];
  for (const { lats, lons, members, ...entry } of byKey.values()) {
    // A group whose cameras have no coordinates cannot be placed; its cameras
    // stay reachable through the picker and counts, which do not use groups.
    if (!lats.length) continue;
    const arc = lonArc(lons);
    const centroid = { lat: lats.reduce((sum, v) => sum + v, 0) / lats.length, lon: arc.mid };
    groups.push({
      ...entry,
      count: entry.ids.length,
      centroid,
      anchor: nearestMember(members, centroid),
      bbox: { south: Math.min(...lats), north: Math.max(...lats), west: arc.west, span: arc.span },
    });
  }
  return groups.sort((a, b) => b.count - a.count || a.key.localeCompare(b.key));
}

/**
 * Union of group boxes, safe across the antimeridian.
 * @param {Array<{south: number, north: number, west: number, span: number}>} boxes
 * @returns {{south: number, north: number, west: number, span: number}}
 */
export function unionBBoxes(boxes) {
  const lons = boxes.flatMap((box) => [box.west, box.west + box.span / 2, box.west + box.span]);
  const arc = lonArc(lons);
  return {
    south: Math.min(...boxes.map((box) => box.south)),
    north: Math.max(...boxes.map((box) => box.north)),
    west: arc.west,
    span: arc.span,
  };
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
