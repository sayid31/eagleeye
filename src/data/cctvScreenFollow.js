// Per-frame hook: keeps the active CCTV video screen oriented for the view mode.
// Policy lives in cctvScreenOrientation.js; this file only reads the camera and
// writes the plane entity's orientation (called from the projection tick).

import * as Cesium from 'cesium';
import { getCameraAngleMode } from '../cameraAngleMode.js';
import { calibratedScreenPose, screenPoseBasisEnu, stepScreenOrientation } from './cctvScreenOrientation.js';
import { S } from './cctvState.js';

const POSE_WRITE_EPSILON_RAD = 1e-5;

function poseQuaternion(pose, position) {
  const { right, up, normal } = screenPoseBasisEnu(pose);
  const enu = Cesium.Matrix4.getMatrix3(Cesium.Transforms.eastNorthUpToFixedFrame(position), new Cesium.Matrix3());
  const toEcef = (v) => Cesium.Matrix3.multiplyByVector(enu, new Cesium.Cartesian3(v[0], v[1], v[2]), new Cesium.Cartesian3());
  const r = toEcef(right);
  const u = toEcef(up);
  const n = toEcef(normal);
  const m = new Cesium.Matrix3(r.x, u.x, n.x, r.y, u.y, n.y, r.z, u.z, n.z);
  return Cesium.Quaternion.fromRotationMatrix(m);
}

/**
 * Advance and apply the screen orientation of the active record.
 * @param {Object} record - Active camera record.
 * @param {number} nowMs - Frame time.
 */
export function updateScreenOrientation(record, nowMs) {
  const runtime = record?.projection;
  const plane = runtime?.planeEntity;
  const position = record?.frustumPositions?.capCenter;
  if (!plane || !position || !S._viewer) return;
  const prev = runtime.screenPose || null;
  const dtMs = runtime.screenPoseAt ? nowMs - runtime.screenPoseAt : 0;
  runtime.screenPoseAt = nowMs;
  const { pose } = stepScreenOrientation({
    mode: getCameraAngleMode(),
    cameraHeadingRad: S._viewer.camera.heading,
    calibratedPose: calibratedScreenPose(record.camera.headingDeg, record.camera.pitchDeg),
    calibrating: S._calibrationMode,
    prevPose: prev,
    dtMs,
  });
  const moved = !prev
    || Math.abs(pose.tilt - prev.tilt) > POSE_WRITE_EPSILON_RAD
    || Math.abs(Math.sin(pose.yaw - prev.yaw)) > POSE_WRITE_EPSILON_RAD;
  runtime.screenPose = pose;
  if (!moved && !runtime.screenPoseStale) return;
  runtime.screenPoseStale = false;
  plane.orientation = poseQuaternion(pose, position);
}
