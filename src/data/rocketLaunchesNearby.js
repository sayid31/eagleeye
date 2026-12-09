// Pure helpers for the Space Missions selection context: nearby-mission list and on-map card spreading.

/** Most nearby missions listed under the selected mission. */
export const MISSION_NEARBY_LIMIT = 6;

/** Card placements tried in turn so cards of one mission fan out around the anchor. */
export const MISSION_CARD_PLACEMENTS = Object.freeze(['above', 'below', 'right', 'left']);

/** Extra anchor gap in px added per full round of placements. */
export const MISSION_CARD_TIER_GAP_PX = 30;

const EARTH_RADIUS_KM = 6371;

function greatCircleKm(a, b) {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLon = (b.lon - a.lon) * rad;
  const h = Math.sin(dLat / 2) ** 2
    + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * Missions closest to the selected one (overlapping map dots first), so the
 * user can switch with one click without hunting for the dot on the map.
 * @param {Array<{id: string, lat: number, lon: number}>} launches All missions.
 * @param {string|null} selectedId Selected mission id.
 * @param {number} [limit] Maximum rows.
 * @returns {Array<{launch: object, index: number, distanceKm: number}>} Nearest first; index is the position in `launches`.
 */
export function nearbyMissionEntries(launches, selectedId, limit = MISSION_NEARBY_LIMIT) {
  const selected = launches.find((launch) => launch.id === selectedId);
  if (!selected || !Number.isFinite(selected.lat) || !Number.isFinite(selected.lon)) return [];
  return launches
    .map((launch, index) => ({ launch, index, distanceKm: greatCircleKm(selected, launch) }))
    .filter((entry) => entry.launch.id !== selectedId && Number.isFinite(entry.distanceKm))
    .sort((a, b) => a.distanceKm - b.distanceKm || a.index - b.index)
    .slice(0, Math.max(0, limit));
}

/**
 * Give each card of the selected mission its own preferred side and gap so the
 * cards fan out instead of stacking on one anchor (e.g. the orbit-position
 * card hiding the projected-orbit label). The overlay host still resolves
 * remaining collisions against these preferences.
 * @param {Array<object>} entries Overlay entries in priority order.
 * @returns {Array<object>} New entries with `placement`, `gapPx`, `verticalOnly` set.
 */
export function spreadMissionCards(entries) {
  return entries.map((entry, index) => ({
    ...entry,
    placement: MISSION_CARD_PLACEMENTS[index % MISSION_CARD_PLACEMENTS.length],
    gapPx: (entry.gapPx ?? 8) + Math.floor(index / MISSION_CARD_PLACEMENTS.length) * MISSION_CARD_TIER_GAP_PX,
    verticalOnly: false,
  }));
}
