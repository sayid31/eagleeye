// src/log/actionCameraPose.js
/**
 * Camera pose for the Action Log: a rounded snapshot of where the camera is
 * and whether it is upright, an inversion check, and a settler that waits for
 * a flight to finish before the pose is read.
 *
 * Pure apart from the camera object handed in (no Cesium import), so it is
 * testable with a fake camera.
 *
 * @module log/actionCameraPose
 */

const DEG = 180 / Math.PI;
/** Quiet camera: how long to wait for a `moveStart` before reading the pose as-is. */
export const POSE_QUIET_MS = 400;
export const POSE_TIMEOUT_MS = 15_000;
/** `fly_route` plays a whole route, so it gets a longer settle window. */
export const POSE_ROUTE_TIMEOUT_MS = 60_000;
const UP_DOT_INVERTED = -0.1;
const ROLL_INVERTED_DEG = 100;

const round = (value, digits) => {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
};
const wrapSigned = (deg) => ((((deg + 180) % 360) + 360) % 360) - 180;
const wrapFull = (deg) => ((deg % 360) + 360) % 360;

/**
 * Snapshot of the camera, or null when it cannot be read.
 * `upDot` is camera.upWC · the surface normal under the camera (1 = upright).
 * @param {object} camera Cesium camera (or a fake with the same fields).
 * @param {object} [ellipsoid] Used for the surface normal; a sphere is assumed without it.
 * @returns {{lat: number, lon: number, h: number, heading: number, pitch: number, roll: number, upDot: number}|null}
 */
export function readCameraPose(camera, ellipsoid) {
  try {
    const carto = camera.positionCartographic;
    const position = camera.positionWC;
    const up = camera.upWC;
    let normal = ellipsoid?.geodeticSurfaceNormal?.(position);
    if (!normal) {
      const len = Math.hypot(position.x, position.y, position.z) || 1;
      normal = { x: position.x / len, y: position.y / len, z: position.z / len };
    }
    const pose = {
      lat: round(carto.latitude * DEG, 5),
      lon: round(carto.longitude * DEG, 5),
      h: round(carto.height, 0),
      heading: round(wrapFull(camera.heading * DEG), 1),
      pitch: round(camera.pitch * DEG, 1),
      roll: round(wrapSigned(camera.roll * DEG), 1),
      upDot: round(up.x * normal.x + up.y * normal.y + up.z * normal.z, 2),
    };
    return Object.values(pose).every(Number.isFinite) ? pose : null;
  } catch {
    // A destroyed or half-built camera has no readable pose; the action is still recorded without one.
    return null;
  }
}

/** True when the camera is upside down: `upDot < -0.1` or `|roll| > 100°`. */
export function isInvertedPose(pose) {
  if (!pose) return false;
  return pose.upDot < UP_DOT_INVERTED || Math.abs(pose.roll) > ROLL_INVERTED_DEG;
}

/**
 * Listens to a camera from creation on; `settle()` resolves with the pose once
 * the camera has stopped. A camera that never moves is read after
 * {@link POSE_QUIET_MS}; one that never stops resolves `settled:false` at the timeout.
 * @param {{camera: object, ellipsoid?: object, setTimer?: Function, clearTimer?: Function}} deps
 */
export function createPoseSettler({
  camera, ellipsoid, setTimer = (fn, ms) => setTimeout(fn, ms), clearTimer = (id) => clearTimeout(id),
}) {
  let started = false;
  let moving = false;
  let wake = null;
  const offStart = camera.moveStart?.addEventListener?.(() => { started = true; moving = true; });
  const offEnd = camera.moveEnd?.addEventListener?.(() => { moving = false; wake?.(); });
  const dispose = () => { offStart?.(); offEnd?.(); };
  const snapshot = (settled) => {
    const pose = readCameraPose(camera, ellipsoid);
    return pose ? { ...pose, settled } : null;
  };

  function settle({ timeoutMs = POSE_TIMEOUT_MS } = {}) {
    return new Promise((resolve) => {
      let quiet = null;
      let timeout = null;
      const finish = (settled) => {
        clearTimer(timeout);
        if (quiet !== null) clearTimer(quiet);
        wake = null;
        dispose();
        resolve(snapshot(settled));
      };
      timeout = setTimer(() => finish(false), timeoutMs);
      const check = () => { if (started && !moving) finish(true); };
      wake = check;
      if (started) { check(); return; }
      // Nothing moved yet: a flight may still begin right after the tool returned.
      quiet = setTimer(() => { quiet = null; if (!started) finish(true); }, POSE_QUIET_MS);
    });
  }

  return { settle, dispose };
}
