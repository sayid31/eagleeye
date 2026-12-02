// src/data/cctvPlacementPriority.js — which cameras the CCTV geometry drain
// places first, and when the layer counts as ready.
//
// The drain places every camera's 3D geometry a few at a time (per-frame
// budget, cctvGeometryQueue.js). Readiness used to mean "every camera in the
// world is placed": ~3,100 cameras at 4 per 120 ms kept the Loading pill on
// for 100+ s even though only ~100 were anywhere near the view. Readiness now
// means "the cameras the operator can see are placed"; the rest keep placing
// in the background, nearest first. Pure functions only (no Cesium, no
// state), so node:test drives them directly. See docs/DECISIONS.md
// 2026-12-02 "CCTV in-view readiness".

import { haversineKm } from './cctvMath.js';

/** @constant {number} Cameras within this distance of the camera's ground
 *  point count toward readiness even when just outside the view rectangle
 *  (a tilted view's rectangle can clip the ground right under the camera). */
export const CCTV_READY_RADIUS_KM = 5;

/** @constant {number} Upper bound on the ready set. A city-wide view can hold
 *  hundreds of cameras; at 4 per 120 ms, 120 cameras place in ~3.6 s. The
 *  nearest ones win; the rest keep placing in the background. */
export const CCTV_READY_MAX_CAMERAS = 120;

/** @constant {number} Ready-set size when no usable view exists (world view,
 *  camera above the horizon, no viewer): a bounded first batch nearest the
 *  camera, ~1.4 s of placement. */
export const CCTV_READY_WORLD_BATCH = 48;

/** @constant {number} A view rectangle wider or taller than this (degrees) is
 *  treated as a world view: "in view" would mean most of a continent. */
export const CCTV_READY_MAX_VIEW_SPAN_DEG = 20;

/** @constant {number} Minimum spacing between two moveEnd re-prioritizations. */
export const CCTV_REPRIORITIZE_THROTTLE_MS = 500;

/**
 * Whether a usable (non-world) view rectangle is given.
 * @param {{west:number,south:number,east:number,north:number}|null|undefined} rect Degrees.
 * @returns {boolean}
 */
export function isLocalViewRect(rect) {
  if (!rect || ![rect.west, rect.south, rect.east, rect.north].every(Number.isFinite)) return false;
  const width = rect.east >= rect.west ? rect.east - rect.west : rect.east + 360 - rect.west;
  const height = rect.north - rect.south;
  return height > 0 && width > 0
    && width <= CCTV_READY_MAX_VIEW_SPAN_DEG && height <= CCTV_READY_MAX_VIEW_SPAN_DEG;
}

/**
 * Whether a coordinate lies in a degree rectangle (antimeridian-aware).
 * @param {number} lat
 * @param {number} lon
 * @param {{west:number,south:number,east:number,north:number}} rect Degrees.
 * @returns {boolean}
 */
export function pointInViewRect(lat, lon, rect) {
  if (!rect || lat < rect.south || lat > rect.north) return false;
  if (rect.east >= rect.west) return lon >= rect.west && lon <= rect.east;
  return lon >= rect.west || lon <= rect.east;
}

/**
 * Orders records for placement: the active camera first, then cameras in the
 * view (or within CCTV_READY_RADIUS_KM of the camera), then everything else,
 * each group nearest-first from the reference point. Without a reference
 * point the input order is kept (after the active camera).
 *
 * @param {Object[]} records Records with `camera.lat`/`camera.lon`.
 * @param {Object} [view={}]
 * @param {{lat:number, lon:number}|null} [view.ref] Camera ground point (degrees).
 * @param {{west:number,south:number,east:number,north:number}|null} [view.rect] View rectangle (degrees).
 * @param {Object|null} [view.active] Active record, always first.
 * @returns {{ordered: Object[], inViewCount: number}} Placement order and how
 *   many records (after the active one) are in view.
 */
export function orderPlacementQueue(records, { ref = null, rect = null, active = null } = {}) {
  const list = Array.isArray(records) ? records : [];
  const hasRef = Number.isFinite(ref?.lat) && Number.isFinite(ref?.lon);
  const localRect = isLocalViewRect(rect) ? rect : null;
  const entries = [];
  for (let i = 0; i < list.length; i += 1) {
    const record = list[i];
    if (!record || record === active) continue;
    const lat = Number(record.camera?.lat);
    const lon = Number(record.camera?.lon);
    const distKm = hasRef && Number.isFinite(lat) && Number.isFinite(lon)
      ? haversineKm(ref.lat, ref.lon, lat, lon)
      : Infinity;
    const inView = (localRect && pointInViewRect(lat, lon, localRect))
      || (localRect !== null && distKm <= CCTV_READY_RADIUS_KM);
    entries.push({ record, distKm, inView, index: i });
  }
  entries.sort((a, b) => (Number(b.inView) - Number(a.inView))
    || (a.distKm - b.distKm)
    || (a.index - b.index));
  const ordered = entries.map((entry) => entry.record);
  if (active && list.includes(active)) ordered.unshift(active);
  return { ordered, inViewCount: entries.filter((entry) => entry.inView).length };
}

/**
 * The records whose placement makes the layer ready: the active camera plus
 * the in-view cameras (capped at CCTV_READY_MAX_CAMERAS, nearest first), or —
 * with no usable view — the first CCTV_READY_WORLD_BATCH of the order.
 *
 * @param {Object[]} ordered Output of orderPlacementQueue().ordered.
 * @param {number} inViewCount Output of orderPlacementQueue().inViewCount.
 * @param {Object|null} [active] Active record (counted on top of the cap).
 * @returns {Set<Object>} Ready set.
 */
export function selectReadySet(ordered, inViewCount, active = null) {
  const list = Array.isArray(ordered) ? ordered : [];
  const hasActive = Boolean(active && list[0] === active);
  const want = inViewCount > 0
    ? Math.min(inViewCount, CCTV_READY_MAX_CAMERAS)
    : CCTV_READY_WORLD_BATCH;
  return new Set(list.slice(0, want + (hasActive ? 1 : 0)));
}

/**
 * Plans a drain from the current view: the placement order of the records
 * still queued, and the ready set drawn from ALL records (so cameras already
 * placed in this drain count as placed, not as missing). Used at drain start
 * (everything queued) and on every throttled moveEnd re-prioritization.
 *
 * @param {Object[]} records Every camera record.
 * @param {Iterable<Object>} queued Records not yet placed in this drain.
 * @param {{ref?: Object|null, rect?: Object|null, active?: Object|null}} [view]
 * @returns {{queue: Object[], readySet: Set<Object>}}
 */
export function planPlacement(records, queued, view = {}) {
  const { ordered, inViewCount } = orderPlacementQueue(records, view);
  const readySet = selectReadySet(ordered, inViewCount, view.active || null);
  const queuedSet = queued instanceof Set ? queued : new Set(queued || []);
  return { queue: ordered.filter((record) => queuedSet.has(record)), readySet };
}

/**
 * Readiness tracker for one drain: counts placed records of the ready set.
 * `markPlaced` returns true exactly once — on the placement that completes
 * the ready set — so the caller publishes readiness a single time.
 *
 * @param {Set<Object>} readySet Records that define readiness.
 * @param {Set<Object>} [placed] Records already placed in this drain.
 * @returns {{ total: number, placedCount: () => number, isReady: () => boolean,
 *   markPlaced: (record: Object) => boolean }}
 */
export function createPlacementReadiness(readySet, placed = new Set()) {
  const pending = new Set();
  for (const record of readySet || []) if (!placed.has(record)) pending.add(record);
  const total = readySet?.size || 0;
  let announced = pending.size === 0;
  return {
    total,
    placedCount: () => total - pending.size,
    isReady: () => pending.size === 0,
    markPlaced(record) {
      if (!pending.delete(record) || announced || pending.size) return false;
      announced = true;
      return true;
    },
  };
}
