import test from 'node:test';
import assert from 'node:assert/strict';
import * as Cesium from 'cesium';
import { uprightHeading } from '../cameraUpright.js';
import {
  CABLE_FLIGHT_ALTITUDE_M,
  CABLE_FLIGHT_DURATION_S,
  cableFlightRangeM,
  flyToCableTarget,
  meanLonLat,
  pickGroundLonLat,
  resolveCableFlightTarget,
} from './cableFlightTarget.js';

const REFERENCE = { lon: 10, lat: 20 };
const CLICK = { lon: 11.5, lat: 20.25 };

test('a cable click targets the picked ground point, not the vertex mean', () => {
  const target = resolveCableFlightTarget({ kind: 'cable', reference: REFERENCE }, CLICK);
  assert.deepEqual(target, CLICK);
});

test('a landing point targets its own coordinates even when a pick exists', () => {
  const target = resolveCableFlightTarget({ kind: 'landing-point', reference: REFERENCE }, CLICK);
  assert.deepEqual(target, REFERENCE);
});

test('a reference stem of a cable targets its reference point', () => {
  const record = { kind: 'cable', clickTarget: 'reference', reference: REFERENCE };
  assert.deepEqual(resolveCableFlightTarget(record, CLICK), REFERENCE);
});

test('a failed pick falls back to the record reference; no reference gives null', () => {
  assert.deepEqual(resolveCableFlightTarget({ kind: 'cable', reference: REFERENCE }, null), REFERENCE);
  assert.deepEqual(
    resolveCableFlightTarget({ kind: 'cable', reference: REFERENCE }, { lon: NaN, lat: 1 }),
    REFERENCE,
  );
  assert.equal(resolveCableFlightTarget({ kind: 'cable' }, null), null);
});

test('pickGroundLonLat converts the ellipsoid pick and returns null on a miss', () => {
  const hit = Cesium.Cartesian3.fromDegrees(12.5, -3.25, 0);
  const viewer = { camera: { pickEllipsoid: () => hit }, scene: { globe: { ellipsoid: Cesium.Ellipsoid.WGS84 } } };
  const lonLat = pickGroundLonLat(viewer, { x: 1, y: 2 });
  assert.ok(Math.abs(lonLat.lon - 12.5) < 1e-9);
  assert.ok(Math.abs(lonLat.lat + 3.25) < 1e-9);
  const miss = { camera: { pickEllipsoid: () => undefined }, scene: { globe: { ellipsoid: Cesium.Ellipsoid.WGS84 } } };
  assert.equal(pickGroundLonLat(miss, { x: 1, y: 2 }), null);
});

function fakeViewer(heading) {
  const calls = { cancel: 0, flights: [] };
  return {
    calls,
    viewer: {
      camera: {
        heading,
        cancelFlight() { calls.cancel += 1; },
        flyToBoundingSphere(sphere, options) { calls.flights.push({ sphere, options }); },
      },
    },
  };
}

test('flyToCableTarget looks at a zero-radius sphere on the target with the upright heading', () => {
  const { viewer, calls } = fakeViewer(Cesium.Math.toRadians(150)); // facing south: turned 180 deg
  flyToCableTarget(viewer, CLICK);

  assert.equal(calls.cancel, 1);
  assert.equal(calls.flights.length, 1);
  const { sphere, options } = calls.flights[0];
  assert.equal(sphere.radius, 0);
  const expected = Cesium.Cartesian3.fromDegrees(CLICK.lon, CLICK.lat, 0);
  assert.ok(Cesium.Cartesian3.equalsEpsilon(sphere.center, expected, 0, 1e-6));
  assert.equal(options.offset.heading, uprightHeading(Cesium.Math.toRadians(150)));
  assert.equal(options.offset.pitch, Cesium.Math.toRadians(-52));
  assert.ok(Math.abs(options.offset.range - 6500 / Math.sin(Cesium.Math.toRadians(52))) < 1e-9);
  assert.equal(options.duration, CABLE_FLIGHT_DURATION_S);
  assert.equal(options.easingFunction, Cesium.EasingFunction.CUBIC_IN_OUT);
});

test('the view centre lands on the click; the old camera-over-target pose missed by ~5 km', () => {
  const pitch = Math.abs(Cesium.Math.toRadians(-52));
  // Flat-earth, small scale: camera altitude and horizontal distance to the view centre.
  const { viewer, calls } = fakeViewer(0);
  flyToCableTarget(viewer, CLICK);
  const { range, pitch: offsetPitch } = calls.flights[0].options.offset;
  const altitude = range * Math.sin(Math.abs(offsetPitch));
  const groundBehindCamera = range * Math.cos(Math.abs(offsetPitch));
  assert.ok(Math.abs(altitude - CABLE_FLIGHT_ALTITUDE_M) < 1e-6);
  // The camera is `groundBehindCamera` from the target and looks straight at it,
  // so the centre ray meets the ground at the target: miss distance is zero.
  const centreRayGroundDistance = altitude / Math.tan(pitch);
  assert.ok(Math.abs(centreRayGroundDistance - groundBehindCamera) < 1e-6);
  // Old code put the camera AT the target at 6.5 km: its centre ray hit ground 6500/tan(52) ahead.
  const oldMissM = CABLE_FLIGHT_ALTITUDE_M / Math.tan(pitch);
  assert.ok(oldMissM > 5000 && oldMissM < 5200);
  assert.ok(Math.abs(cableFlightRangeM() - range) < 1e-9);
});

test('meanLonLat averages longitude across the antimeridian', () => {
  const mean = meanLonLat([[179, 10], [-179, 20]]);
  assert.ok(Math.abs(Math.abs(mean.lon) - 180) < 1e-9);
  assert.equal(mean.lat, 15);
  const plain = meanLonLat([[10, 0], [20, 10]]);
  assert.ok(Math.abs(plain.lon - 15) < 1e-9);
  assert.equal(meanLonLat([]), null);
});
