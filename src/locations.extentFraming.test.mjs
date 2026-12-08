// searchAndFlyTo frames a Nominatim result by the place's extent, and a flight that ends
// near terrain keeps a clearance above the ground (islands were a 250 m close-up, a
// highland camera ended ~3 m above the hill). Real Nominatim fixtures, stub viewer.
//
// Run with: bun run test   (node --test)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as Cesium from 'cesium';
import { ARRIVAL_CLEARANCE_M, rangeForClearance } from './arrivalClearance.js';
import { reportMeshFloorCell, _clearMeshFloorCellsForTest } from './data/groundFloor.js';
import { flyToLandmark, searchAndFlyTo } from './locations.js';

const PLACES = JSON.parse(fs.readFileSync(new URL('./__fixtures__/nominatimPlaces.json', import.meta.url), 'utf8'));

/** globe.getHeight returns undefined, as it does under Google 3D tiles. */
function stubViewer() {
  const flights = [];
  return {
    flights,
    scene: { globe: { getHeight: () => undefined }, canvas: { clientWidth: 0, clientHeight: 0 } },
    camera: {
      positionCartographic: { longitude: 0, latitude: 0, height: 1200 },
      cancelFlight() {},
      flyTo(options) { flights.push(options); },
      flyToBoundingSphere(sphere, options) { flights.push({ sphere, ...options }); },
      lookAt() {},
      lookAtTransform() {},
    },
  };
}

/** Serve one Nominatim hit for the search route; every other route (terrain, Places) fails. */
async function searchFixture(key, viewer = stubViewer(), options = {}) {
  const priorFetch = globalThis.fetch;
  const priorWindow = globalThis.window;
  globalThis.window = {};
  globalThis.fetch = async (url) => (String(url).startsWith('/api/nominatim/search')
    ? { ok: true, json: async () => [PLACES[key]] }
    : { ok: false, status: 404, json: async () => ({}) });
  try {
    const destination = await searchAndFlyTo(viewer, PLACES[key].query, options);
    return { destination, viewer, flight: viewer.flights[0] };
  } finally {
    globalThis.fetch = priorFetch;
    globalThis.window = priorWindow;
  }
}

/** Camera height above the flight's target: range x sin(-pitch). */
const heightAboveTarget = ({ offset }) => offset.range * Math.sin(-offset.pitch);

test('an island is framed from far above, straight down, north-up', async () => {
  const { destination, flight } = await searchFixture('sulawesi');
  assert.equal(destination.navigationMode, 'region-overview');
  assert.equal(Cesium.Math.toDegrees(flight.offset.pitch), -90);
  assert.equal(flight.offset.heading, 0);
  assert.ok(heightAboveTarget(flight) >= 1000 * 1000, `${heightAboveTarget(flight)} m`);
  assert.ok(destination.rangeM >= 1000 * 1000);
});

test('a sea, a province and an overseas-inflated country are not framed as a close-up or from space', async () => {
  const sea = await searchFixture('javaSea');
  assert.ok(heightAboveTarget(sea.flight) >= 150 * 1000);
  const province = await searchFixture('sulawesiSelatan');
  assert.ok(heightAboveTarget(province.flight) >= 800 * 1000, 'the old gate gave 78 km');
  const france = await searchFixture('france');
  assert.ok(heightAboveTarget(france.flight) <= 7000 * 1000);
  const nz = await searchFixture('newZealand');
  assert.ok(heightAboveTarget(nz.flight) <= 7000 * 1000);
});

test('a peak and a lake get an oblique, upright natural-feature view', async () => {
  const peak = await searchFixture('mountEverest');
  assert.equal(peak.destination.navigationMode, 'natural-overview');
  assert.ok(Cesium.Math.toDegrees(peak.flight.offset.pitch) > -90);
  assert.ok(Math.abs(peak.flight.offset.heading) <= Math.PI / 2);
  assert.ok(heightAboveTarget(peak.flight) >= 3000);
});

test('an explicit overview of a landmark is never the 250 m close-up', async () => {
  const { destination, flight } = await searchFixture('eiffelTower', stubViewer(), { viewMode: 'overview' });
  assert.equal(destination.navigationMode, 'poi-overview');
  assert.notEqual(destination.rangeM, 250);
  assert.ok(flight.offset.range >= 300);
});

test('a requested range or a close view keeps the close flight', async () => {
  const ranged = await searchFixture('sulawesi', stubViewer(), { range: 800 });
  assert.equal(ranged.destination.navigationMode, 'explicit-range');
  const close = await searchFixture('sulawesi', stubViewer(), { forceClose: true });
  assert.equal(close.destination.navigationMode, 'region-close');
});

test('rangeForClearance lengthens a flight whose camera would be too low', () => {
  // 250 m at -25 deg is 106 m above the target: below 200 m, so the range grows.
  const grown = rangeForClearance(250, -25, 0, ARRIVAL_CLEARANCE_M);
  assert.ok(Math.abs(grown * Math.sin((25 * Math.PI) / 180) - ARRIVAL_CLEARANCE_M) < 1e-6);
  assert.equal(rangeForClearance(5000, -35, 0, ARRIVAL_CLEARANCE_M), 5000, 'a high camera is untouched');
  assert.equal(rangeForClearance(250, -25, 0, 0), 250, 'clearance 0 disables it');
  assert.equal(rangeForClearance(250, 0, 0, ARRIVAL_CLEARANCE_M), 250, 'a level camera gains nothing from range');
  assert.ok(rangeForClearance(250, -35, 120, ARRIVAL_CLEARANCE_M) < rangeForClearance(250, -35, 0, ARRIVAL_CLEARANCE_M) + 1e-9);
});

test('a flight over highlands with no globe height reads the ground-floor cache and clears the terrain', () => {
  _clearMeshFloorCellsForTest();
  try {
    const lat = -1.9758;
    const lon = 120.2949;
    reportMeshFloorCell(lat, lon, 1441);
    const viewer = stubViewer();
    const flight = flyToLandmark(viewer, lat, lon, {
      range: 250, pitch: -25, buildingHeight: 0, minClearanceM: ARRIVAL_CLEARANCE_M,
    });
    const target = Cesium.Cartographic.fromCartesian(flight.targetPosition);
    assert.ok(Math.abs(target.height - 1441) < 1, 'the target stands on the sampled ground, not on 0 m');
    const cameraAboveGround = flight.range * Math.sin((25 * Math.PI) / 180);
    assert.ok(cameraAboveGround >= ARRIVAL_CLEARANCE_M - 1e-6, `${cameraAboveGround} m`);
    assert.equal(viewer.flights.length, 1);
  } finally {
    _clearMeshFloorCellsForTest();
  }
});

test('with no ground sample the flight uses the safe default: ground at the caller elevation, clearance kept', () => {
  _clearMeshFloorCellsForTest();
  const viewer = stubViewer();
  const unknown = flyToLandmark(viewer, 10.1234, 20.4321, {
    range: 250, pitch: -25, buildingHeight: 0, minClearanceM: ARRIVAL_CLEARANCE_M,
  });
  assert.equal(Cesium.Cartographic.fromCartesian(unknown.targetPosition).height.toFixed(3), '0.000');
  assert.ok(unknown.range * Math.sin((25 * Math.PI) / 180) >= ARRIVAL_CLEARANCE_M - 1e-6);
  const curated = flyToLandmark(viewer, 10.1234, 20.4321, { range: 250, pitch: -25, groundElevation: 768 });
  assert.equal(curated.range, 250, 'without minClearanceM a curated flight is unchanged');
  assert.ok(Math.abs(Cesium.Cartographic.fromCartesian(curated.targetPosition).height - (768 + 30)) < 1);
});
