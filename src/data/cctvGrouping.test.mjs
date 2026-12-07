import test from 'node:test';
import assert from 'node:assert/strict';
import { bboxExtentKm, buildGroupIndex, cctvGroupKey, lonArc, nearestMember, unionBBoxes } from './cctvGrouping.js';

// Fake cameras and coordinates only (test-only).
const cam = (id, name, extra = {}) => ({ id, name, lat: -6.2, lon: 106.8, ...extra });

test('toll corridor is the name prefix before KM', () => {
  assert.deepEqual(cctvGroupKey(cam('a', 'Tol JORR E KM 51+000 Arah Timur')), { key: 'corridor:jorr e', label: 'Tol JORR E', kind: 'corridor' });
  assert.deepEqual(cctvGroupKey(cam('b', 'Tol Dalam Kota KM 17+000')), { key: 'corridor:dalam kota', label: 'Tol Dalam Kota', kind: 'corridor' });
});

test('toll variants (case, spacing, no gap before digits) share one key', () => {
  const keys = ['Tol JORR E KM 51+000', 'tol  jorr   e km 12+500', '  TOL JORR E   KM51+200 Lajur 2'].map((name) => cctvGroupKey(cam('x', name)).key);
  assert.equal(new Set(keys).size, 1);
  assert.equal(keys[0], 'corridor:jorr e');
});

test('a toll name without KM falls back to its city group', () => {
  const group = cctvGroupKey(cam('a', 'Tol Gate Example', { cityId: 'jakarta', city: 'Jakarta' }));
  assert.deepEqual(group, { key: 'city:jakarta', label: 'Jakarta', kind: 'city' });
});

test('non-toll cameras group by cityId, then city', () => {
  assert.equal(cctvGroupKey(cam('a', 'Cam 1', { cityId: 'austin', city: 'Austin' })).key, 'city:austin');
  const byCity = cctvGroupKey(cam('b', 'Cam 2', { city: '  New   York ' }));
  assert.deepEqual(byCity, { key: 'city:new york', label: 'New York', kind: 'city' });
});

test('a camera with neither city nor toll name lands in an Other grid cell', () => {
  const a = cctvGroupKey({ id: 'a', name: 'Cam', lat: 10.4, lon: 20.9 });
  const b = cctvGroupKey({ id: 'b', name: 'Cam', lat: 10.9, lon: 20.1 });
  const c = cctvGroupKey({ id: 'c', name: 'Cam', lat: 11.2, lon: 20.1 });
  assert.equal(a.label, 'Other');
  assert.equal(a.key, b.key);
  assert.notEqual(a.key, c.key);
  assert.equal(cctvGroupKey({ id: 'd' }).label, 'Other');
});

test('every camera lands in exactly one group', () => {
  const cameras = [
    cam('1', 'Tol JORR E KM 1+000'),
    cam('2', 'Tol JORR E KM 2+000'),
    cam('3', 'Tol Dalam Kota KM 3+000'),
    cam('4', 'Cam', { cityId: 'austin', city: 'Austin', lat: 30.2, lon: -97.7 }),
    cam('5', 'Odd name ???', { lat: 1.2, lon: 2.3 }),
    cam('6', ''),
  ];
  const groups = buildGroupIndex(cameras);
  const seen = groups.flatMap((group) => group.ids);
  assert.deepEqual([...seen].sort(), ['1', '2', '3', '4', '5', '6']);
  assert.equal(groups.reduce((sum, group) => sum + group.count, 0), cameras.length);
});

test('group index: counts, centroid, bounding box, names, order', () => {
  const groups = buildGroupIndex([
    cam('1', 'Tol JORR E KM 1+000', { lat: -6.0, lon: 106.0 }),
    cam('2', 'Tol JORR E KM 2+000', { lat: -6.4, lon: 107.0 }),
    cam('3', 'Tol JORR E KM 3+000', { lat: -6.2, lon: 106.5 }),
    cam('4', 'Cam', { cityId: 'x', city: 'X', lat: 1, lon: 1 }),
  ]);
  assert.equal(groups[0].key, 'corridor:jorr e');
  assert.equal(groups[0].count, 3);
  assert.ok(Math.abs(groups[0].centroid.lat - -6.2) < 1e-9);
  assert.ok(Math.abs(groups[0].centroid.lon - 106.5) < 1e-9);
  assert.deepEqual(groups[0].bbox, { south: -6.4, north: -6.0, west: 106.0, span: 1.0 });
  assert.deepEqual(groups[0].names, ['Tol JORR E KM 1+000', 'Tol JORR E KM 2+000', 'Tol JORR E KM 3+000']);
  assert.equal(groups[1].count, 1);
});

test('hover names are capped at five', () => {
  const cameras = Array.from({ length: 9 }, (_, i) => cam(`c${i}`, `Tol A KM ${i}+000`));
  assert.equal(buildGroupIndex(cameras)[0].names.length, 5);
});

test('dateline safety: centroid and box cross the antimeridian the short way', () => {
  const [group] = buildGroupIndex([
    cam('1', 'Tol A KM 1+0', { lon: 179.5 }),
    cam('2', 'Tol A KM 2+0', { lon: -179.5 }),
  ]);
  assert.ok(Math.abs(Math.abs(group.centroid.lon) - 180) < 1e-9);
  assert.ok(Math.abs(group.bbox.span - 1) < 1e-9);
  assert.ok(Math.abs(group.bbox.west - 179.5) < 1e-9);
});

test('lonArc: one point has zero span; wide spread keeps the shorter arc', () => {
  assert.deepEqual(lonArc([10]), { west: 10, span: 0, mid: 10 });
  const arc = lonArc([-170, 170]);
  assert.ok(Math.abs(arc.span - 20) < 1e-9);
});

test('union of boxes covers both and stays dateline safe', () => {
  const union = unionBBoxes([
    { south: 0, north: 1, west: 179, span: 0.5 },
    { south: -2, north: 0.5, west: -179.5, span: 0.5 },
  ]);
  assert.equal(union.south, -2);
  assert.equal(union.north, 1);
  assert.ok(Math.abs(union.span - 2) < 1e-9);
  assert.ok(Math.abs(union.west - 179) < 1e-9);
});

test('bbox extent in km shrinks east-west with latitude', () => {
  const equator = bboxExtentKm({ south: -0.5, north: 0.5, span: 1 });
  const north60 = bboxExtentKm({ south: 59.5, north: 60.5, span: 1 });
  assert.ok(Math.abs(equator.heightKm - 111.32) < 1e-6);
  assert.ok(north60.widthKm < equator.widthKm * 0.55);
});

test('anchor: the member nearest to the centroid, a real camera', () => {
  const cams = [
    { id: 'a', name: 'Tol Ring KM 1+000', lat: 0, lon: 0 },
    { id: 'b', name: 'Tol Ring KM 2+000', lat: 0, lon: 0.4 },
    { id: 'c', name: 'Tol Ring KM 3+000', lat: 0, lon: 1 },
  ];
  const [group] = buildGroupIndex(cams);
  assert.deepEqual(group.anchor, { lat: 0, lon: 0.4 });
});

test('anchor: a curved corridor whose centroid is far from every member', () => {
  // A U-shaped corridor: the centroid lies in the empty middle of the U.
  const cams = [[0, 0], [0.5, 0], [1, 0], [1, 1], [1, 2], [0.5, 2], [0, 2]].map(([lat, lon], i) => ({
    id: `u${i}`, name: `Tol U KM ${i}+000`, lat, lon,
  }));
  const [group] = buildGroupIndex(cams);
  const members = cams.map(({ lat, lon }) => `${lat}:${lon}`);
  assert.ok(members.includes(`${group.anchor.lat}:${group.anchor.lon}`));
  const dist = (p) => Math.hypot(p.lat - group.centroid.lat, p.lon - group.centroid.lon);
  assert.ok(dist(group.anchor) > 0.1, 'centroid is not on any camera');
  for (const cam of cams) assert.ok(dist(group.anchor) <= dist(cam) + 1e-9);
});

test('anchor: nearest member is found across the antimeridian', () => {
  const near = nearestMember([{ lat: 0, lon: -179.9 }, { lat: 0, lon: 170 }], { lat: 0, lon: 179.95 });
  assert.deepEqual(near, { lat: 0, lon: -179.9 });
});
