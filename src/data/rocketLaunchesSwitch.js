// Pure rules for switching between Space Missions: map-hit grouping and Prev/Next stepping.

import { missionRosterEntries, shortMissionLabel } from './rocketLaunchesNormalize.js';

/** A click within this many px of a launch marker counts as a hit on it (dimmed dots are only 3 px wide). */
export const MISSION_PICK_RADIUS_PX = 8;

/**
 * Mission ids under one click: the ids Cesium picked, then any other marker
 * within the pick radius (nearest first). Duplicates collapse, order is stable.
 * @param {Array<string|null|undefined>} pickedIds Mission ids of drill-picked entities, top first.
 * @param {Array<{id: string, x: number, y: number}>} markers Visible launch markers in canvas px.
 * @param {{x: number, y: number}} point Click position in canvas px.
 * @param {number} [radiusPx] Pick radius.
 * @returns {string[]}
 */
export function missionHitIds(pickedIds, markers, point, radiusPx = MISSION_PICK_RADIUS_PX) {
  const ids = [];
  for (const id of pickedIds) if (id && !ids.includes(id)) ids.push(id);
  const near = markers
    .map((marker) => ({ id: marker.id, distance: Math.hypot(marker.x - point.x, marker.y - point.y) }))
    .filter((entry) => Number.isFinite(entry.distance) && entry.distance <= radiusPx)
    .sort((a, b) => a.distance - b.distance);
  for (const { id } of near) if (!ids.includes(id)) ids.push(id);
  return ids;
}

/**
 * Rows for the overlap picker and the hover tooltip.
 * @param {Array<{id: string, name?: string, launchTime?: string}>} launches All missions.
 * @param {string[]} ids Mission ids to list.
 * @returns {Array<{id: string, name: string, date: string}>} In `ids` order; unknown ids are skipped.
 */
export function missionPickRows(launches, ids) {
  return ids
    .map((id) => launches.find((launch) => launch.id === id))
    .filter(Boolean)
    .map((launch) => ({
      id: launch.id,
      name: shortMissionLabel(launch.name || 'Unnamed mission', 40),
      date: launch.launchTime?.slice(0, 10) || 'Date unavailable',
    }));
}

/**
 * Prev/Next order is the roster order (most complete data first, then newest
 * launch first), so stepping walks the same list the user sees.
 * @param {Array<object>} launches All missions.
 * @returns {string[]} Mission ids in step order.
 */
export function missionStepOrder(launches) {
  return missionRosterEntries(launches).map((entry) => entry.launch.id);
}

/**
 * Mission one step away from the selected one; stepping wraps around the ends.
 * @param {Array<object>} launches All missions.
 * @param {string|null} selectedId Selected mission id.
 * @param {number} delta -1 for previous, +1 for next.
 * @returns {{id: string|null, position: number, total: number}} `position` is 1-based; 0 with no selection.
 */
export function stepMission(launches, selectedId, delta) {
  const order = missionStepOrder(launches);
  const current = order.indexOf(selectedId);
  if (current < 0) return { id: null, position: 0, total: order.length };
  const next = (current + delta + order.length) % order.length;
  return { id: order[next], position: next + 1, total: order.length };
}

/**
 * Header label such as "3 of 12" for the selected mission.
 * @param {Array<object>} launches All missions.
 * @param {string|null} selectedId Selected mission id.
 * @returns {string}
 */
export function missionPositionLabel(launches, selectedId) {
  const { position, total } = stepMission(launches, selectedId, 0);
  return position ? `${position} of ${total}` : '';
}
