import test from 'node:test';
import assert from 'node:assert/strict';
import * as Cesium from 'cesium';
import cctvLayer from './cctv.js';
import { CCTV_BADGE_ENTER_ALTITUDE_M, CCTV_GROUP_ID_PREFIX } from './cctvConstants.js';
import { refreshAmbientCards } from './cctvAmbientCards.js';
import { applyIconCollapse, buildLayerGroupIndex, flyToGroupBadge, groupBadgeFromPick, handleGroupBadgeHover, hideGroupBadges, refreshGroupBadges } from './cctvGroupLayer.js';
import { S } from './cctvState.js';

// Fake cameras on fake coordinates (test-only); two toll corridors far apart on screen + one city.
const SPECS = [
  ['t1', 'Tol Alpha KM 1+000', 0, 'a'], ['t2', 'Tol Alpha KM 2+000', 0.01, 'a'],
  ['b1', 'Tol Beta KM 1+000', 20, 'b'],
  ['c1', 'Cam 1', 40, 'c', 'example-city', 'Example City'],
];

// Cesium's LabelCollection needs a DOM canvas; the layer only uses add/removeAll/length.
function fakeLabelCollection() {
  const labels = [];
  return {
    get length() { return labels.length; },
    add: (options) => { const label = { ...options }; labels.push(label); return label; },
    removeAll: () => { labels.length = 0; },
  };
}

function fakeViewer(heightRef, flights) {
  const camera = {
    positionCartographic: { get height() { return heightRef.value; } },
    positionWC: Cesium.Cartesian3.fromDegrees(0, 0, 3_000_000),
    frustum: { fov: Math.PI / 3, aspectRatio: 1.6 },
    flyTo: (options) => flights.push(options),
  };
  return {
    isDestroyed: () => false,
    camera,
    trackedEntity: undefined,
    scene: {
      camera,
      canvas: { clientWidth: 1000, clientHeight: 600 },
      primitives: { add: () => {}, remove: () => {} },
      cartesianToCanvasCoordinates: (position) => {
        const carto = Cesium.Cartographic.fromCartesian(position);
        return { x: 100 + Cesium.Math.toDegrees(carto.longitude) * 15, y: 300 };
      },
      pick: () => undefined,
      requestRender: () => {},
    },
  };
}

function setup(height = 60_000) {
  const heightRef = { value: height };
  const flights = [];
  S._viewer = fakeViewer(heightRef, flights);
  S._enabled = true;
  S._activeCameraId = 'c1';
  S._badgeMode = false;
  S._groupLabels = fakeLabelCollection();
  S._groupBillboards = fakeLabelCollection();
  S._records = SPECS.map(([id, name, lon, , cityId, city]) => ({
    camera: { id, name, lat: 0, lon, cityId, city },
    billboard: { show: true },
  }));
  S._recordById = new Map(S._records.map((record) => [record.camera.id, record]));
  buildLayerGroupIndex();
  return { heightRef, flights };
}

function shown() {
  return S._records.filter((record) => record.billboard.show).map((record) => record.camera.id);
}

test('badge mode hides icons except the selected camera and draws one badge per group', () => {
  setup();
  refreshGroupBadges();
  assert.equal(S._badgeMode, true);
  assert.deepEqual(shown(), ['c1']);
  assert.equal(S._groupBillboards.length, 3);
  const captions = [...S._groupBadges.values()].map((badge) => badge.caption).sort();
  assert.deepEqual(captions, [`Example City · 1`, `Tol Alpha · 2`, `Tol Beta · 1`]);
});

test('below the exit altitude icons return; the hysteresis band keeps the mode', () => {
  const { heightRef } = setup();
  refreshGroupBadges();
  heightRef.value = 4300;
  refreshGroupBadges();
  assert.equal(S._badgeMode, true);
  heightRef.value = 4000;
  refreshGroupBadges();
  assert.equal(S._badgeMode, false);
  assert.equal(S._groupBillboards.length, 0);
  assert.equal(S._groupLabels.length, 0);
  assert.equal(shown().length, 4);
});

test('selecting another camera in badge mode draws it as an icon', () => {
  setup();
  refreshGroupBadges();
  S._activeCameraId = 'b1';
  applyIconCollapse();
  assert.deepEqual(shown(), ['b1']);
});

test('nearby badges merge into one super-badge', () => {
  setup();
  S._records[3].camera.lon = 0.02; // Example City lands on top of Tol Alpha
  buildLayerGroupIndex();
  refreshGroupBadges();
  const captions = [...S._groupBadges.values()].map((badge) => badge.caption).sort();
  assert.deepEqual(captions, [`Tol Alpha +1 more · 3`, `Tol Beta · 1`]);
});

test('detection callouts follow the mode: only the selected camera in badge mode', () => {
  setup();
  assert.equal(cctvLayer.getDetectableObjects().length, 4);
  refreshGroupBadges();
  const objects = cctvLayer.getDetectableObjects();
  assert.deepEqual(objects.map((object) => object.sourceId), ['c1']);
});

test('hover shows the caption and first camera names in the tooltip and grows the pin; leaving resets', () => {
  setup();
  S._viewer.scene.canvas.style = {};
  refreshGroupBadges();
  const badge = [...S._groupBadges.values()].find((entry) => entry.key === 'corridor:alpha');
  assert.equal(badge.primitive.id, `${CCTV_GROUP_ID_PREFIX}corridor:alpha`);
  S._viewer.scene.pick = () => ({ id: `${CCTV_GROUP_ID_PREFIX}corridor:alpha`, primitive: badge.primitive });
  handleGroupBadgeHover({ x: 1, y: 1 });
  assert.equal(S._groupTooltip.text, `Tol Alpha · 2\nTol Alpha KM 1+000\nTol Alpha KM 2+000`);
  assert.equal(S._groupTooltip.show, true);
  assert.ok(badge.primitive.scale > 1);
  assert.equal(S._viewer.scene.canvas.style.cursor, 'pointer');
  S._viewer.scene.pick = () => undefined;
  handleGroupBadgeHover({ x: 2, y: 2 });
  assert.equal(S._groupTooltip.show, false);
  assert.equal(badge.primitive.scale, 1);
  assert.equal(S._viewer.scene.canvas.style.cursor, '');
});

test('pins carry an image and sit on a real member camera of the group', () => {
  setup();
  refreshGroupBadges();
  const badge = [...S._groupBadges.values()].find((entry) => entry.key === 'corridor:alpha');
  assert.match(badge.primitive.image, /^data:image\/svg\+xml/);
  assert.equal(badge.primitive.verticalOrigin, Cesium.VerticalOrigin.BOTTOM);
  assert.equal(badge.primitive.horizontalOrigin, Cesium.HorizontalOrigin.CENTER);
  const carto = Cesium.Cartographic.fromCartesian(badge.primitive.position);
  assert.ok([0, 0.01].some((lon) => Math.abs(Cesium.Math.toDegrees(carto.longitude) - lon) < 1e-9));
});

test('click flies north-up to a pose below the badge altitude', () => {
  const { flights } = setup();
  refreshGroupBadges();
  const badge = groupBadgeFromPick({ id: `${CCTV_GROUP_ID_PREFIX}corridor:alpha` });
  assert.ok(badge);
  assert.equal(flyToGroupBadge(badge), true);
  const [flight] = flights;
  const target = Cesium.Cartographic.fromCartesian(flight.destination);
  assert.ok(target.height < CCTV_BADGE_ENTER_ALTITUDE_M);
  assert.equal(flight.orientation.heading, 0);
  assert.ok(Math.abs(Cesium.Math.toDegrees(target.longitude) - 0.005) < 1e-6);
  assert.equal(groupBadgeFromPick({ id: 'c1' }), null);
});

test('click does nothing while a tracked entity owns the camera', () => {
  const { flights } = setup();
  refreshGroupBadges();
  S._viewer.trackedEntity = {};
  const badge = groupBadgeFromPick({ id: `${CCTV_GROUP_ID_PREFIX}corridor:beta` });
  assert.equal(flyToGroupBadge(badge), false);
  assert.equal(flights.length, 0);
});

test('pin mode publishes no ambient cards; leaving it lets the cards select again', () => {
  setup();
  const published = [];
  S._cctvOverlayHost = { setEntries: (_id, entries) => published.push(entries.length) };
  for (const record of S._records) record.position = Cesium.Cartesian3.fromDegrees(record.camera.lon, 0, 0);
  S._cardIds = new Set(['t1', 'b1']);
  refreshGroupBadges();
  refreshAmbientCards();
  assert.equal(S._cardIds.size, 0);
  assert.equal(published.at(-1), 0);
  S._viewer.camera.positionCartographic = { height: 100, latitude: 0, longitude: 0 };
  refreshGroupBadges();
  assert.equal(S._badgeMode, false);
  S._cardIds = new Set();
  refreshAmbientCards();
  assert.ok(S._cardIds.size > 0);
});

test('hiding the badges (layer disabled) restores icons and keeps the catalog and counts', () => {
  setup();
  S._count = S._records.length;
  refreshGroupBadges();
  hideGroupBadges();
  assert.equal(shown().length, 4);
  assert.equal(S._groupBillboards.length, 0);
  assert.equal(S._groupLabels.length, 0);
  assert.equal(cctvLayer.getStats().count, 4);
  assert.equal(S._groupIndex.reduce((sum, group) => sum + group.count, 0), S._records.length);
});
