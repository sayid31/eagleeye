// Pure orientation policy of the CCTV video screen (the framed monitor plane).
//
// A screen pose is {yaw, tilt} in radians in the local ENU frame at the plane:
//   yaw  = azimuth the screen looks along (0 = north, clockwise), i.e. the map
//          camera heading the screen is aligned to;
//   tilt = 0 for a vertical screen, PI/2 for a flat card lying face-up.
// There is no roll term, so the screen can never roll. The pose maps to the
// same right/up/normal construction as planeOrientationFor (cctvGeometry.js).

import { CAMERA_ANGLE_MODES } from '../cameraAngleMode.js';

/** Easing time constant: ~95% of a mode switch is done after 3x this (~300 ms). */
export const SCREEN_EASE_TAU_MS = 100;
/** Frames longer than this are clamped so a stalled tab never overshoots in one step. */
export const SCREEN_EASE_MAX_DT_MS = 100;
/** Below this remaining distance (rad) the eased pose snaps onto the target. */
export const SCREEN_POSE_EPSILON_RAD = 1e-4;

const TWO_PI = Math.PI * 2;
const FLAT_TILT_RAD = Math.PI / 2;

/**
 * Wrap an angle into (-PI, PI].
 * @param {number} rad
 * @returns {number}
 */
export function wrapAngleRad(rad) {
  const wrapped = ((rad + Math.PI) % TWO_PI + TWO_PI) % TWO_PI - Math.PI;
  return wrapped === -Math.PI ? Math.PI : wrapped;
}

/**
 * Target pose for the current view mode.
 * 2D (atas): flat card facing the viewer, card-top toward screen top.
 * 3D (samping): vertical, yawed to face the map camera heading.
 * @param {string} mode - A CAMERA_ANGLE_MODES value.
 * @param {number} cameraHeadingRad - Map camera heading.
 * @returns {{yaw: number, tilt: number}}
 */
export function resolveScreenTargetPose(mode, cameraHeadingRad) {
  const yaw = wrapAngleRad(Number.isFinite(cameraHeadingRad) ? cameraHeadingRad : 0);
  return { yaw, tilt: mode === CAMERA_ANGLE_MODES.ATAS ? FLAT_TILT_RAD : 0 };
}

/**
 * Move `prev` toward `target` by an exponential ease (monotonic, no overshoot);
 * yaw takes the short way around 360 degrees.
 * @param {{yaw: number, tilt: number}} prev
 * @param {{yaw: number, tilt: number}} target
 * @param {number} dtMs
 * @returns {{yaw: number, tilt: number}}
 */
export function easeScreenPose(prev, target, dtMs) {
  const dt = Math.min(Math.max(Number(dtMs) || 0, 0), SCREEN_EASE_MAX_DT_MS);
  const k = 1 - Math.exp(-dt / SCREEN_EASE_TAU_MS);
  const dYaw = wrapAngleRad(target.yaw - prev.yaw);
  const dTilt = target.tilt - prev.tilt;
  if (Math.abs(dYaw) < SCREEN_POSE_EPSILON_RAD && Math.abs(dTilt) < SCREEN_POSE_EPSILON_RAD) {
    return { yaw: target.yaw, tilt: target.tilt };
  }
  return { yaw: wrapAngleRad(prev.yaw + dYaw * k), tilt: prev.tilt + dTilt * k };
}

/**
 * One step of the screen orientation.
 * While calibrating the screen holds its calibrated world pose (no follow, no easing).
 * @param {Object} input
 * @param {string} input.mode - Camera angle mode.
 * @param {number} input.cameraHeadingRad
 * @param {{yaw: number, tilt: number}} input.calibratedPose - Pose from the camera's own heading/pitch.
 * @param {boolean} input.calibrating
 * @param {{yaw: number, tilt: number}|null} input.prevPose - Null on the first frame (snaps).
 * @param {number} input.dtMs
 * @returns {{target: {yaw: number, tilt: number}, pose: {yaw: number, tilt: number}}}
 */
export function stepScreenOrientation({ mode, cameraHeadingRad, calibratedPose, calibrating, prevPose, dtMs }) {
  if (calibrating) return { target: calibratedPose, pose: calibratedPose };
  const target = resolveScreenTargetPose(mode, cameraHeadingRad);
  return { target, pose: prevPose ? easeScreenPose(prevPose, target, dtMs) : target };
}

/**
 * Pose of the camera's own calibrated view axis (what planeOrientationFor builds).
 * @param {number} headingDeg
 * @param {number} pitchDeg - Negative = looking down.
 * @returns {{yaw: number, tilt: number}}
 */
export function calibratedScreenPose(headingDeg, pitchDeg) {
  return {
    yaw: wrapAngleRad((headingDeg * Math.PI) / 180),
    tilt: Math.min(Math.max((-pitchDeg * Math.PI) / 180, 0), FLAT_TILT_RAD),
  };
}

/**
 * ENU unit vectors [east, north, up] of the screen's local axes:
 * right (+X, texture right), up (+Y, texture top), normal (+Z, toward the viewer).
 * @param {{yaw: number, tilt: number}} pose
 * @returns {{right: number[], up: number[], normal: number[]}}
 */
export function screenPoseBasisEnu({ yaw, tilt }) {
  const sy = Math.sin(yaw);
  const cy = Math.cos(yaw);
  const st = Math.sin(tilt);
  const ct = Math.cos(tilt);
  const dir = [sy * ct, cy * ct, -st];
  const up = [sy * st, cy * st, ct];
  const right = [
    dir[1] * up[2] - dir[2] * up[1],
    dir[2] * up[0] - dir[0] * up[2],
    dir[0] * up[1] - dir[1] * up[0],
  ];
  return { right, up, normal: dir.map((v) => -v) };
}
