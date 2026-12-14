import test from 'node:test';
import assert from 'node:assert/strict';
import * as Cesium from 'cesium';
import cctvLayer from './cctv.js';
import { CCTV_GROUP_ID_PREFIX } from './cctvConstants.js';
import { refreshAmbientCards } from './cctvAmbientCards.js';
import { applyIconCollapse, flyToGroupBadge, groupBadgeFromPick, handleGroupBadgeHover, hideGroupBadges, refreshGroupBadges } from './cctvGroupLayer.js';
import { S } from './cctvState.js';

// Fake cameras on fake coordinates (test-only): 110 cameras in three tight spots
// 20 degrees apart (about 300 px on the fake viewer), so pin mode needs > 100 in view.
const SPECS = [
  ...Array.from({ length: 60 }, (_, i) => [`t${i}`, `Tol Alpha KM ${i}+000`, i * 0.001]),
  ...Array.from({ length: 30 }, (_, i) => [`b${i}`, `Tol Beta KM ${i}+000`, 20 + i * 0.001]),
  ...Array.from({ length: 20 }, (_, i) => [`c${i}`, `Cam ${i}`, 40 + i * 0.001, 'example-city', 'Example City']),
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
  S._activeCameraId = 'c0';
  S._badgeMode = false;
  S._groupLabels = fakeLabelCollection();
  S._groupBillboards = fakeLabelCollection();
  S._records = SPECS.map(([id, name, lon, , cityId, city]) => ({
    camera: { id, name, lat: 0, lon, cityId, city },
    billboard: { show: true, position: Cesium.Cartesian3.fromDegrees(lon, 0, 0) },
  }));
  S._recordById = new Map(S._records.map((record) => [record.camera.id, record]));
  return { heightRef, flights };
}

function shown() {
  return S._records.filter((record) => record.billboard.show).map((record) => record.camera.id);
}

const ALPHA_ID = `${CCTV_GROUP_ID_PREFIX}cluster:t0`;

test('pin mode hides icons except the selected camera and draws one pin per proximity cluster', () => {
  setup();
  refreshGroupBadges();
  assert.equal(S._badgeMode, true);
  assert.deepEqual(shown(), ['c0']);
  assert.equal(S._groupBillboards.length, 3);
  const captions = [...S._groupBadges.values()].map((badge) => badge.caption).sort();
  assert.deepEqual(captions, ['20 cameras', '30 cameras', '60 cameras']);
  assert.ok([...S._groupBadges.values()].every((badge) => badge.label === ''), 'clusters carry no name label');
  assert.equal(S._groupLabels.length, 1, 'only the hover tooltip label exists');
  assert.equal([...S._groupBadges.values()].reduce((sum, badge) => sum + badge.count, 0), S._records.length);
});

test('few cameras in view or a low camera show icons; the hysteresis band keeps the mode', () => {
  const { heightRef } = setup();
  refreshGroupBadges();
  heightRef.value = 1_600;
  refreshGroupBadges();
  assert.equal(S._badgeMode, true);
  heightRef.value = 1_000;
  refreshGroupBadges();
  assert.equal(S._badgeMode, false);
  assert.equal(S._groupBillboards.length, 0);
  assert.equal(shown().length, SPECS.length);
  heightRef.value = 1_600;
  refreshGroupBadges();
  assert.equal(S._badgeMode, false);
  heightRef.value = 60_000;
  refreshGroupBadges();
  assert.equal(S._badgeMode, true);
  S._records.length = 70;
  refreshGroupBadges();
  assert.equal(S._badgeMode, false);
});

test('pin identity (leader camera) is stable across rebuilds', () => {
  setup();
  refreshGroupBadges();
  const first = [...S._groupBadges.keys()].sort();
  S._records.reverse();
  refreshGroupBadges();
  assert.deepEqual([...S._groupBadges.keys()].sort(), first);
});

test('selecting another camera in pin mode draws it as an icon', () => {
  setup();
  refreshGroupBadges();
  S._activeCameraId = 'b3';
  applyIconCollapse();
  assert.deepEqual(shown(), ['b3']);
});

test('detection callouts follow the mode: none for cameras under a count pin', () => {
  setup();
  hideGroupBadges();
  assert.equal(cctvLayer.getDetectableObjects().length, SPECS.length);
  refreshGroupBadges();
  // c0 is selected but stands under a 20-camera pin: the pin shows only its number.
  assert.ok(S._clusteredIds.has('c0'));
  assert.deepEqual(cctvLayer.getDetectableObjects(), []);
  // Pins still drawn while the mode flag reads individual (hysteresis band, mid-flight): same answer.
  S._badgeMode = false;
  assert.deepEqual(cctvLayer.getDetectableObjects(), []);
  hideGroupBadges();
  assert.equal(S._clusteredIds.size, 0);
});

test('detection callouts: the drawn pins decide even when the cluster id set is stale', () => {
  setup();
  hideGroupBadges();
  refreshGroupBadges();
  for (const record of S._records) record.position = record.billboard.position;
  S._clusteredIds = new Set();
  S._badgeMode = false;
  assert.deepEqual(cctvLayer.getDetectableObjects(), []);
});

test('hover shows the caption and first camera names in the tooltip and grows the pin; leaving resets', () => {
  setup();
  S._viewer.scene.canvas.style = {};
  refreshGroupBadges();
  const badge = S._groupBadges.get(ALPHA_ID);
  assert.equal(badge.primitive.id, ALPHA_ID);
  S._viewer.scene.pick = () => ({ id: ALPHA_ID, primitive: badge.primitive });
  handleGroupBadgeHover({ x: 1, y: 1 });
  assert.equal(S._groupTooltip.text, ['60 cameras', ...[0, 1, 2, 3, 4].map((i) => `Tol Alpha KM ${i}+000`)].join('\n'));
  assert.equal(S._groupTooltip.show, true);
  assert.ok(badge.primitive.scale > 1);
  assert.equal(S._viewer.scene.canvas.style.cursor, 'pointer');
  S._viewer.scene.pick = () => undefined;
  handleGroupBadgeHover({ x: 2, y: 2 });
  assert.equal(S._groupTooltip.show, false);
  assert.equal(badge.primitive.scale, 1);
  assert.equal(S._viewer.scene.canvas.style.cursor, '');
});

test('pins carry an image and sit on their leader camera', () => {
  setup();
  refreshGroupBadges();
  const badge = S._groupBadges.get(ALPHA_ID);
  assert.match(badge.primitive.image, /^data:image\/svg\+xml/);
  assert.equal(badge.primitive.verticalOrigin, Cesium.VerticalOrigin.BOTTOM);
  assert.equal(badge.primitive.horizontalOrigin, Cesium.HorizontalOrigin.CENTER);
  const carto = Cesium.Cartographic.fromCartesian(badge.primitive.position);
  assert.ok(Math.abs(Cesium.Math.toDegrees(carto.longitude)) < 1e-9);
});

test('click flies north-up to the cluster centre at a lower altitude that splits it', () => {
  const { flights } = setup();
  refreshGroupBadges();
  const badge = groupBadgeFromPick({ id: ALPHA_ID });
  assert.ok(badge);
  assert.equal(flyToGroupBadge(badge), true);
  const [flight] = flights;
  const target = Cesium.Cartographic.fromCartesian(flight.destination);
  assert.ok(target.height <= 60_000 * 0.7 + 1);
  assert.equal(flight.orientation.heading, 0);
  assert.ok(Math.abs(Cesium.Math.toDegrees(target.longitude) - 0.0295) < 1e-6);
  assert.equal(groupBadgeFromPick({ id: 'c0' }), null);
});

test('click does nothing while a tracked entity owns the camera', () => {
  const { flights } = setup();
  refreshGroupBadges();
  S._viewer.trackedEntity = {};
  const badge = groupBadgeFromPick({ id: `${CCTV_GROUP_ID_PREFIX}cluster:b0` });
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

test('hiding the pins (layer disabled) restores icons and keeps the catalog and counts', () => {
  setup();
  S._count = S._records.length;
  refreshGroupBadges();
  hideGroupBadges();
  assert.equal(shown().length, SPECS.length);
  assert.equal(S._groupBillboards.length, 0);
  assert.equal(S._groupLabels.length, 0);
  assert.equal(cctvLayer.getStats().count, SPECS.length);
});
