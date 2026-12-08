// src/arrivalClearance.js — keeps a flight's final camera above the ground it believes is there.
//
// flyToLandmark places the camera `range` metres from a target along `pitch`. Over
// raised terrain with no sampled height (Google 3D tiles do not feed globe.getHeight)
// the target sat at 0 m while the ground was ~1,441 m, so a "250 m" camera ended inside
// the hill. The ground height now comes from the shared ground-floor cache; this adds the
// minimum clearance on top. Pure — see docs/DECISIONS.md "Arrival clearance".

/** Least height, in metres, a searched-for flight's camera keeps above the believed ground. */
export const ARRIVAL_CLEARANCE_M = 200;

/**
 * Smallest `range` whose camera keeps `clearanceM` above the ground.
 *
 * @param {number} rangeM Requested distance from the target.
 * @param {number} pitchDeg Camera pitch in degrees (negative looks down).
 * @param {number} targetAboveGroundM Target height above the ground it stands on.
 * @param {number} [clearanceM] Required camera height above the ground; 0 disables.
 * @returns {number} `rangeM`, or a longer range when the camera would be too low.
 */
export function rangeForClearance(rangeM, pitchDeg, targetAboveGroundM, clearanceM = ARRIVAL_CLEARANCE_M) {
  if (!(clearanceM > 0) || !Number.isFinite(rangeM)) return rangeM;
  const lift = Math.sin(-(pitchDeg * Math.PI) / 180);
  // A level or upward camera gains no height from range; leave it to the caller.
  if (!(lift > 0.05)) return rangeM;
  const needed = (clearanceM - (Number.isFinite(targetAboveGroundM) ? targetAboveGroundM : 0)) / lift;
  return Math.max(rangeM, needed);
}
