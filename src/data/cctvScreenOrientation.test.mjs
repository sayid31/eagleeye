import test from 'node:test';
import assert from 'node:assert/strict';
import { CAMERA_ANGLE_MODES } from '../cameraAngleMode.js';
import {
  calibratedScreenPose,
  easeScreenPose,
  resolveScreenTargetPose,
  screenPoseBasisEnu,
  stepScreenOrientation,
  wrapAngleRad,
} from './cctvScreenOrientation.js';

const deg = (d) => (d * Math.PI) / 180;
const close = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} != ${b}`);

test('2D faces the viewer: flat card, normal up, card-top toward screen top', () => {
  const heading = deg(40);
  const pose = resolveScreenTargetPose(CAMERA_ANGLE_MODES.ATAS, heading);
  const { normal, up } = screenPoseBasisEnu(pose);
  close(normal[2], 1);
  close(up[0], Math.sin(heading));
  close(up[1], Math.cos(heading));
  close(up[2], 0);
});

test('3D yaws to the heading and stays vertical without roll', () => {
  for (const h of [0, 33, 180, 301]) {
    const pose = resolveScreenTargetPose(CAMERA_ANGLE_MODES.SAMPING, deg(h));
    const { right, up, normal } = screenPoseBasisEnu(pose);
    assert.equal(pose.tilt, 0);
    close(up[2], 1);
    close(right[2], 0);
    close(normal[2], 0);
    close(normal[0], -Math.sin(deg(h)));
    close(normal[1], -Math.cos(deg(h)));
  }
});

test('calibrating keeps the calibrated pose and ignores mode and heading', () => {
  const calibratedPose = calibratedScreenPose(75, -22);
  const out = stepScreenOrientation({
    mode: CAMERA_ANGLE_MODES.ATAS, cameraHeadingRad: deg(200), calibratedPose,
    calibrating: true, prevPose: { yaw: 0, tilt: 1 }, dtMs: 16,
  });
  assert.deepEqual(out.pose, calibratedPose);
  close(out.pose.tilt, deg(22));
});

test('easing converges monotonically without overshoot', () => {
  const target = { yaw: deg(90), tilt: Math.PI / 2 };
  let pose = { yaw: 0, tilt: 0 };
  let elapsed = 0;
  let last = 0;
  while (elapsed < 300) {
    pose = easeScreenPose(pose, target, 16);
    elapsed += 16;
    assert.ok(pose.tilt >= last && pose.tilt <= target.tilt);
    assert.ok(pose.yaw <= target.yaw);
    last = pose.tilt;
  }
  assert.ok(pose.tilt > 0.9 * target.tilt, 'about 300 ms is nearly done');
  for (let i = 0; i < 200; i += 1) pose = easeScreenPose(pose, target, 16);
  assert.deepEqual(pose, target);
});

test('yaw takes the short way across 360 to 0', () => {
  const next = easeScreenPose({ yaw: deg(350), tilt: 0 }, { yaw: deg(10), tilt: 0 }, 50);
  const moved = wrapAngleRad(next.yaw - deg(350));
  assert.ok(moved > 0 && moved < deg(20));
  const back = easeScreenPose({ yaw: deg(10), tilt: 0 }, { yaw: deg(350), tilt: 0 }, 50);
  assert.ok(wrapAngleRad(back.yaw - deg(10)) < 0);
});

test('first frame snaps to the target', () => {
  const out = stepScreenOrientation({
    mode: CAMERA_ANGLE_MODES.SAMPING, cameraHeadingRad: deg(15), calibratedPose: { yaw: 0, tilt: 0 },
    calibrating: false, prevPose: null, dtMs: 0,
  });
  assert.deepEqual(out.pose, out.target);
});
