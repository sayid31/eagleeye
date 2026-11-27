// Upright heading: the helper itself, the curated data it guards, and the
// locations.js flight seams that every voice/search/preset flight goes through.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as Cesium from 'cesium';
import {
  READABLE_HEADING_LIMIT_DEG,
  isReadableHeadingDeg,
  uprightHeading,
  uprightHeadingDeg,
} from './cameraUpright.js';
import { CITY_POIS, flyToLandmark, flyToPOI, flyToPresetLocation } from './locations.js';
import { SCENE_RECIPES } from './scenes/recipes.js';
import {
  CAMERA_ANGLE_MODES,
  setCameraAngleMode,
  _resetCameraAngleModeForTest,
} from './cameraAngleMode.js';

function stubViewer() {
  const flights = [];
  return {
    flights,
    scene: { globe: null, canvas: { clientWidth: 0, clientHeight: 0 } },
    camera: {
      positionCartographic: { longitude: 0, latitude: 0, height: 1200 },
      frustum: { fov: Cesium.Math.toRadians(60), aspectRatio: 1.6 },
      cancelFlight() {},
      flyTo(options) { flights.push(options); },
      flyToBoundingSphere(sphere, options) { flights.push({ sphere, ...options }); },
      lookAt() {},
      lookAtTransform() {},
    },
  };
}

const flownHeadingDeg = (viewer, index = 0) => {
  const flight = viewer.flights[index];
  const radians = flight.offset ? flight.offset.heading : flight.orientation.heading;
  return Cesium.Math.toDegrees(radians);
};

test('readable headings pass through unchanged, edges included', () => {
  for (const [input, expected] of [[0, 0], [30, 30], [90, 90], [-90, -90], [270, -90], [315, -45], [360, 0], [-45, -45]]) {
    assert.equal(uprightHeadingDeg(input), expected, `${input}°`);
    assert.equal(isReadableHeadingDeg(input), true, `${input}° is readable`);
  }
});

test('an upside-down heading is turned 180° — same line of sight, seen from the other side', () => {
  for (const [input, expected] of [[180, 0], [200, 20], [225, 45], [135, -45], [91, -89], [-180, 0], [540, 0], [-135, 45]]) {
    assert.equal(uprightHeadingDeg(input), expected, `${input}°`);
    assert.equal(isReadableHeadingDeg(input), false, `${input}° is not readable`);
  }
});

test('the result is always inside the readable range, for any input', () => {
  for (let deg = -720; deg <= 720; deg += 7.5) {
    const out = uprightHeadingDeg(deg);
    assert.ok(Math.abs(out) <= READABLE_HEADING_LIMIT_DEG, `${deg}° → ${out}°`);
    assert.ok(isReadableHeadingDeg(out));
  }
});

test('the radian twin agrees and a missing heading means north', () => {
  assert.ok(Math.abs(uprightHeading(Math.PI)) < 1e-12);
  assert.ok(Math.abs(uprightHeading(Cesium.Math.toRadians(200)) - Cesium.Math.toRadians(20)) < 1e-12);
  assert.equal(uprightHeading(Cesium.Math.toRadians(45)), Cesium.Math.toRadians(45));
  assert.equal(uprightHeading(Number.NaN), 0);
  assert.equal(uprightHeading(undefined), 0);
  assert.equal(uprightHeadingDeg(Number.POSITIVE_INFINITY), 0);
});

test('flyToLandmark lands a curated heading of 180 facing north (the Surabaya Tugu Pahlawan case)', () => {
  _resetCameraAngleModeForTest();
  const viewer = stubViewer();
  flyToLandmark(viewer, -7.24611, 112.7375, { heading: 180, pitch: -28, range: 450 });
  assert.ok(Math.abs(flownHeadingDeg(viewer)) < 1e-9);
  // The completion lookAt reuses the same offset, so the settled pose is upright too.
  assert.ok(Math.abs(Cesium.Math.toDegrees(viewer.flights[0].offset.heading)) < 1e-9);
});

test('flyToLandmark keeps a readable curated heading exactly', () => {
  const viewer = stubViewer();
  flyToLandmark(viewer, 40.7, -74.0, { heading: 45, pitch: -25, range: 850 });
  assert.ok(Math.abs(flownHeadingDeg(viewer) - 45) < 1e-9);
});

test('voice locationId close view and every curated POI fly upright, in both camera-angle modes', () => {
  for (const mode of [CAMERA_ANGLE_MODES.ATAS, CAMERA_ANGLE_MODES.SAMPING]) {
    setCameraAngleMode(mode);
    const close = stubViewer();
    flyToPresetLocation(close, 'surabaya', { range: 250 });
    assert.ok(isReadableHeadingDeg(flownHeadingDeg(close)), `${mode} surabaya close`);
    for (const [cityId, city] of Object.entries(CITY_POIS)) {
      city.pois.forEach((poi, index) => {
        const viewer = stubViewer();
        flyToPOI(viewer, cityId, index);
        const heading = flownHeadingDeg(viewer);
        assert.ok(isReadableHeadingDeg(heading), `${mode} ${poi.name}: ${heading}°`);
        assert.ok(Math.abs(heading - uprightHeadingDeg(poi.heading || 0)) < 1e-9, `${poi.name} keeps its axis`);
      });
    }
  }
  _resetCameraAngleModeForTest();
});

test('a city overview flight states a north-up, straight-down orientation', () => {
  const viewer = stubViewer();
  const result = flyToPresetLocation(viewer, 'surabaya', { viewMode: 'overview' });
  assert.equal(result.navigationMode, 'city-overview');
  assert.equal(viewer.flights[0].orientation.heading, 0);
  assert.equal(viewer.flights[0].orientation.pitch, -Math.PI / 2);
  assert.equal(viewer.flights[0].orientation.roll, 0);
});

test('every built-in scene recipe keyframe is readable', () => {
  for (const recipe of SCENE_RECIPES) {
    for (const [index, frame] of (recipe.cameraPath || []).entries()) {
      assert.ok(isReadableHeadingDeg(frame.heading || 0), `${recipe.id} keyframe ${index}: ${frame.heading}°`);
    }
  }
});
