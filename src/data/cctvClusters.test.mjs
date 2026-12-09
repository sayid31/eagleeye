import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CCTV_CLUSTER_FLIGHT_MIN_ALTITUDE_M,
  CCTV_CLUSTER_RADIUS_PX,
  CCTV_INDIVIDUAL_ENTER_ALTITUDE_M,
  CCTV_INDIVIDUAL_ENTER_COUNT,
  CCTV_INDIVIDUAL_EXIT_ALTITUDE_M,
  CCTV_INDIVIDUAL_EXIT_COUNT,
} from './cctvConstants.js';
import { clusterFlightTarget, clusterScreenPoints, nextIndividualMode, subClusterCount } from './cctvClusters.js';

// Fake cameras only (test-only): a lat/lon lattice, `step` degrees apart.
function lattice(rows, cols, step, lat0 = -7, lon0 = 111) {
  const cameras = [];
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) cameras.push({ id: `cam-${r}-${c}`, lat: lat0 + r * step, lon: lon0 + c * step });
  }
  return cameras;
}
const pt = (id, x, y) => ({ id, x, y });
const total = (clusters) => clusters.reduce((sum, cluster) => sum + cluster.members.length, 0);

test('clustering: a partition; near points merge, far points stay apart', () => {
  const points = [pt('a', 0, 0), pt('b', 30, 0), pt('c', 500, 500), pt('d', 520, 500), pt('e', -900, 40)];
  const clusters = clusterScreenPoints(points);
  assert.equal(clusters.length, 3);
  assert.equal(total(clusters), points.length);
  assert.deepEqual(clusters.map((cluster) => cluster.members.length).sort(), [1, 2, 2]);
});

test('clustering: the radius is exclusive and cell borders do not split a pair', () => {
  assert.equal(clusterScreenPoints([pt('a', 0, 0), pt('b', CCTV_CLUSTER_RADIUS_PX, 0)]).length, 2);
  assert.equal(clusterScreenPoints([pt('a', CCTV_CLUSTER_RADIUS_PX - 1, 0), pt('b', CCTV_CLUSTER_RADIUS_PX + 1, 0)]).length, 1);
  assert.equal(clusterScreenPoints([pt('a', -1, -1), pt('b', 1, 1)]).length, 1);
});

test('clustering: previous leaders keep leading, so identity survives a pan', () => {
  const points = [pt('a', 0, 0), pt('b', 40, 0)];
  assert.equal(points[clusterScreenPoints(points)[0].leader].id, 'a');
  const kept = clusterScreenPoints(points, CCTV_CLUSTER_RADIUS_PX, new Set(['b']));
  assert.equal(kept.length, 1);
  assert.equal(points[kept[0].leader].id, 'b');
});

test('clustering: 20,000 points finish fast (grid, not N^2)', () => {
  const points = Array.from({ length: 20_000 }, (_, i) => pt(`p${i}`, (i % 200) * 9, Math.floor(i / 200) * 9));
  const started = performance.now();
  const clusters = clusterScreenPoints(points);
  assert.ok(performance.now() - started < 1500);
  assert.equal(total(clusters), points.length);
});

test('individual mode: low or sparse enters, high and crowded leaves, the band holds', () => {
  assert.equal(nextIndividualMode(false, CCTV_INDIVIDUAL_ENTER_ALTITUDE_M - 1, 5000), true);
  assert.equal(nextIndividualMode(false, 90_000, CCTV_INDIVIDUAL_ENTER_COUNT), true);
  assert.equal(nextIndividualMode(true, CCTV_INDIVIDUAL_EXIT_ALTITUDE_M, CCTV_INDIVIDUAL_EXIT_COUNT + 1), false);
  assert.equal(nextIndividualMode(true, 90_000, CCTV_INDIVIDUAL_EXIT_COUNT), true);
  assert.equal(nextIndividualMode(true, CCTV_INDIVIDUAL_EXIT_ALTITUDE_M - 1, 5000), true);
  assert.equal(nextIndividualMode(false, 90_000, CCTV_INDIVIDUAL_ENTER_COUNT + 1), false);
  assert.equal(nextIndividualMode(true, Number.NaN, 5000), true);
});

test('flight: the target splits the cluster into >= 2 sub-clusters', () => {
  const members = lattice(20, 20, 0.02);
  const target = clusterFlightTarget(members, { currentAltitudeM: 400_000 });
  assert.ok(subClusterCount(members, target.altitudeM) >= 2);
  assert.ok(target.altitudeM < 400_000 * 0.7 + 1);
  assert.ok(Math.abs(target.lat - (-7 + 0.19)) < 1e-9);
});

test('flight: every click makes progress, down to a close final level', () => {
  const members = lattice(8, 8, 0.0004);
  let altitudeM = 300_000;
  let clicks = 0;
  for (; clicks < 40; clicks += 1) {
    const target = clusterFlightTarget(members, { currentAltitudeM: altitudeM });
    assert.ok(target.altitudeM < altitudeM || target.altitudeM === CCTV_CLUSTER_FLIGHT_MIN_ALTITUDE_M);
    altitudeM = target.altitudeM;
    if (target.final) break;
  }
  assert.ok(altitudeM <= CCTV_INDIVIDUAL_ENTER_ALTITUDE_M);
  assert.ok(clicks < 40);
});

test('flight: identical coordinates and a single camera fly to the floor', () => {
  const same = [{ lat: 1, lon: 2 }, { lat: 1, lon: 2 }, { lat: 1, lon: 2 }];
  assert.deepEqual(clusterFlightTarget(same, { currentAltitudeM: 50_000 }), { lat: 1, lon: 2, altitudeM: CCTV_CLUSTER_FLIGHT_MIN_ALTITUDE_M, final: true });
  assert.equal(clusterFlightTarget([{ lat: 1, lon: 2 }], { currentAltitudeM: 50_000 }).altitudeM, CCTV_CLUSTER_FLIGHT_MIN_ALTITUDE_M);
});

test('flight: a cluster across the antimeridian centres on the short side', () => {
  const members = [{ lat: 0, lon: 179.99 }, { lat: 0, lon: -179.99 }, { lat: 0.2, lon: 179.9 }, { lat: 0.2, lon: -179.9 }];
  const { lon } = clusterFlightTarget(members, { currentAltitudeM: 100_000 });
  assert.ok(Math.abs(Math.abs(lon) - 180) < 0.1);
});
