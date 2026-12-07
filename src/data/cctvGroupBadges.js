// Pure rules of the CCTV group badges: when they show, how neighbours merge,
// where a click flies. No Cesium, no layer state.

import {
  CCTV_BADGE_ENTER_ALTITUDE_M,
  CCTV_BADGE_EXIT_ALTITUDE_M,
  CCTV_BADGE_MIN_SEPARATION_PX,
  CCTV_GROUP_FLIGHT_MAX_ALTITUDE_M,
  CCTV_GROUP_FLIGHT_MIN_ALTITUDE_M,
  CCTV_GROUP_FLIGHT_PADDING,
} from './cctvConstants.js';
import { bboxExtentKm } from './cctvGrouping.js';

const DEFAULT_FOV_RAD = Math.PI / 3;

/**
 * Badge mode with hysteresis: on above the enter altitude, off only below the
 * exit altitude, unchanged in between.
 * @param {boolean} wasBadges - Mode before this check.
 * @param {number} altitudeM - Camera altitude in metres.
 * @returns {boolean}
 */
export function nextBadgeMode(wasBadges, altitudeM) {
  if (!Number.isFinite(altitudeM)) return Boolean(wasBadges);
  if (altitudeM > CCTV_BADGE_ENTER_ALTITUDE_M) return true;
  if (altitudeM < CCTV_BADGE_EXIT_ALTITUDE_M) return false;
  return Boolean(wasBadges);
}

/**
 * Whether a camera icon is replaced by its group badge.
 * @param {boolean} badgeMode
 * @param {string} cameraId
 * @param {Iterable<string|null|undefined>} exemptIds - Selected/active cameras, always drawn.
 * @returns {boolean}
 */
export function iconCollapsed(badgeMode, cameraId, exemptIds) {
  if (!badgeMode) return false;
  for (const id of exemptIds) if (id && id === cameraId) return false;
  return true;
}

/**
 * Whether the ambient thumbnail cards may show: not while the group pins do
 * (they come back when the pins dissolve into individual cameras).
 * @param {boolean} badgeMode
 * @returns {boolean}
 */
export function ambientCardsAllowed(badgeMode) {
  return !badgeMode;
}

/** Badge caption: "<label> · <count>". */
export function badgeCaption(label, count) {
  return `${label} · ${count}`;
}

/**
 * Greedy screen-space merge of badges, largest group first. A badge within
 * `minSeparationPx` of an earlier kept badge folds into it.
 * @param {Array<{key: string, label: string, count: number, x: number, y: number}>} points
 * @param {number} [minSeparationPx]
 * @returns {Array<{key: string, label: string, count: number, memberKeys: string[], merged: number, caption: string}>}
 *   `key` is the seed (largest) group; `merged` counts the groups folded in.
 */
export function mergeBadges(points, minSeparationPx = CCTV_BADGE_MIN_SEPARATION_PX) {
  const order = [...points].sort((a, b) => b.count - a.count || a.key.localeCompare(b.key));
  const kept = [];
  for (const point of order) {
    const seed = kept.find((badge) => Math.hypot(badge.x - point.x, badge.y - point.y) < minSeparationPx);
    if (seed) {
      seed.memberKeys.push(point.key);
      seed.count += point.count;
      seed.merged += 1;
    } else {
      kept.push({ key: point.key, label: point.label, x: point.x, y: point.y, count: point.count, memberKeys: [point.key], merged: 0 });
    }
  }
  return kept.map(({ x, y, ...badge }) => ({
    ...badge,
    caption: badge.merged > 0
      ? `${badge.label} +${badge.merged} more · ${badge.count}`
      : badgeCaption(badge.label, badge.count),
  }));
}

/**
 * Pose a badge click flies to: the box centre, straight down and north-up, at
 * the altitude that fits the padded box, kept below the badge exit altitude.
 * @param {{south: number, north: number, west: number, span: number}} bbox
 * @param {number} [fovRad] - Limiting (smaller) field of view of the camera.
 * @returns {{lat: number, lon: number, altitudeM: number}}
 */
export function groupFlightTarget(bbox, fovRad = DEFAULT_FOV_RAD) {
  const { heightKm, widthKm } = bboxExtentKm(bbox);
  const halfExtentM = (Math.max(heightKm, widthKm) * 1000) / 2;
  const fitM = (halfExtentM * CCTV_GROUP_FLIGHT_PADDING) / Math.tan(fovRad / 2);
  const lon = ((((bbox.west + bbox.span / 2) + 180) % 360) + 360) % 360 - 180;
  return {
    lat: (bbox.south + bbox.north) / 2,
    lon,
    altitudeM: Math.min(CCTV_GROUP_FLIGHT_MAX_ALTITUDE_M, Math.max(CCTV_GROUP_FLIGHT_MIN_ALTITUDE_M, fitM)),
  };
}
