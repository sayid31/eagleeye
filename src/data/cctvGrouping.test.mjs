import test from 'node:test';
import assert from 'node:assert/strict';
import { bboxExtentKm, cctvGroupKey, lonArc } from './cctvGrouping.js';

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

test('lonArc: one point has zero span; wide spread keeps the shorter arc', () => {
  assert.deepEqual(lonArc([10]), { west: 10, span: 0, mid: 10 });
  const arc = lonArc([-170, 170]);
  assert.ok(Math.abs(arc.span - 20) < 1e-9);
});

test('bbox extent in km shrinks east-west with latitude', () => {
  const equator = bboxExtentKm({ south: -0.5, north: 0.5, span: 1 });
  const north60 = bboxExtentKm({ south: 59.5, north: 60.5, span: 1 });
  assert.ok(Math.abs(equator.heightKm - 111.32) < 1e-6);
  assert.ok(north60.widthKm < equator.widthKm * 0.55);
});
