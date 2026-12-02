// src/data/cctvPlacementPriority.test.mjs — in-view readiness and placement
// order for the CCTV geometry drain.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  CCTV_READY_MAX_CAMERAS,
  CCTV_READY_WORLD_BATCH,
  createPlacementReadiness,
  isLocalViewRect,
  orderPlacementQueue,
  planPlacement,
  pointInViewRect,
  selectReadySet,
} from './cctvPlacementPriority.js';

const rec = (id, lat, lon) => ({ camera: { id, lat, lon } });

// Denpasar view (test-only coordinates): ~0.1° box around the city.
const DENPASAR = { lat: -8.6705, lon: 115.2167 };
const DENPASAR_RECT = { west: 115.15, south: -8.73, east: 115.28, north: -8.6 };

/** 3 cameras in view, 2 just outside it (and outside the 5 km radius), 3 far away. */
function catalog() {
  return [
    rec('london', 51.5, -0.12),
    rec('in-a', -8.65, 115.22),
    rec('austin', 30.27, -97.74),
    rec('in-b', -8.70, 115.20),
    rec('near-radius', -8.70, 115.29), // just east of the rect, ~8.7 km away
    rec('in-c', -8.62, 115.25),
    rec('jakarta', -6.2, 106.8),
    rec('edge', -8.74, 115.21), // just south of the rect, ~7.6 km away
  ];
}

test('view rectangle: local vs world, antimeridian containment', () => {
  assert.equal(isLocalViewRect(DENPASAR_RECT), true);
  assert.equal(isLocalViewRect({ west: -180, south: -90, east: 180, north: 90 }), false);
  assert.equal(isLocalViewRect(null), false);
  const wrap = { west: 179, south: -1, east: -179, north: 1 };
  assert.equal(isLocalViewRect(wrap), true);
  assert.equal(pointInViewRect(0, 179.5, wrap), true);
  assert.equal(pointInViewRect(0, -179.5, wrap), true);
  assert.equal(pointInViewRect(0, 0, wrap), false);
});

test('order: active first, then in-view nearest-first, then everything else by distance', () => {
  const records = catalog();
  const active = records[2]; // austin — far away, but the active camera always leads
  const { ordered, inViewCount } = orderPlacementQueue(records, { ref: DENPASAR, rect: DENPASAR_RECT, active });
  const ids = ordered.map((r) => r.camera.id);
  assert.equal(ids[0], 'austin');
  assert.equal(inViewCount, 3);
  assert.deepEqual(ids.slice(1, 4).sort(), ['in-a', 'in-b', 'in-c']);
  // in-a (~2.3 km) is nearer the camera than in-b (~3.8 km) and in-c (~6.6 km).
  assert.deepEqual(ids.slice(1, 4), ['in-a', 'in-b', 'in-c']);
  // Out-of-view records follow by distance: the two Bali edge cameras, then Jakarta, then London.
  assert.deepEqual(ids.slice(4), ['edge', 'near-radius', 'jakarta', 'london']);
  assert.equal(ordered.length, records.length, 'ordering never drops or duplicates a camera');
  assert.equal(new Set(ordered).size, records.length);
});

test('radius: a camera within 5 km of the camera ground point counts as in view outside the rect', () => {
  const records = [rec('in', -8.65, 115.22), rec('just-outside', -8.6705, 115.2167 + 0.04)];
  const tightRect = { west: 115.20, south: -8.69, east: 115.23, north: -8.64 };
  const { ordered, inViewCount } = orderPlacementQueue(records, { ref: DENPASAR, rect: tightRect });
  assert.equal(inViewCount, 2, '~4.4 km east of the camera, outside the rect, still in the ready radius');
  assert.deepEqual(ordered.map((r) => r.camera.id), ['in', 'just-outside'], 'nearest first within the in-view group');
});

test('readiness rule: ready exactly when every in-view camera is placed, announced once', () => {
  const records = catalog();
  const { ordered, inViewCount } = orderPlacementQueue(records, { ref: DENPASAR, rect: DENPASAR_RECT });
  const readySet = selectReadySet(ordered, inViewCount);
  assert.deepEqual([...readySet].map((r) => r.camera.id), ['in-a', 'in-b', 'in-c']);

  const readiness = createPlacementReadiness(readySet);
  assert.equal(readiness.total, 3);
  assert.equal(readiness.isReady(), false);
  assert.equal(readiness.markPlaced(records[0]), false, 'placing London does not count');
  assert.equal(readiness.markPlaced(ordered[0]), false);
  assert.equal(readiness.markPlaced(ordered[1]), false);
  assert.equal(readiness.placedCount(), 2);
  assert.equal(readiness.markPlaced(ordered[2]), true, 'the last in-view placement flips ready');
  assert.equal(readiness.isReady(), true);
  assert.equal(readiness.markPlaced(ordered[2]), false, 'ready is announced once');
  assert.equal(readiness.markPlaced(records[6]), false, 'background placements never re-announce');
});

test('world view or no camera: a bounded first batch defines ready', () => {
  const records = Array.from({ length: 500 }, (_, i) => rec(`c${i}`, (i % 160) - 80, ((i * 7) % 360) - 180));
  const world = { west: -180, south: -90, east: 180, north: 90 };
  const withRef = orderPlacementQueue(records, { ref: { lat: 0, lon: 0 }, rect: world });
  assert.equal(withRef.inViewCount, 0);
  assert.equal(selectReadySet(withRef.ordered, withRef.inViewCount).size, CCTV_READY_WORLD_BATCH);
  const noCamera = orderPlacementQueue(records, {});
  assert.deepEqual(noCamera.ordered, records, 'no reference point keeps catalog order');
  assert.equal(selectReadySet(noCamera.ordered, 0).size, CCTV_READY_WORLD_BATCH);
});

test('a dense view caps the ready set; the active camera rides on top of the cap', () => {
  const records = Array.from({ length: 400 }, (_, i) => rec(`d${i}`, -8.66 + (i % 20) * 0.001, 115.2 + Math.floor(i / 20) * 0.001));
  const active = records[399];
  const { ordered, inViewCount } = orderPlacementQueue(records, { ref: DENPASAR, rect: DENPASAR_RECT, active });
  assert.equal(inViewCount, 399);
  const ready = selectReadySet(ordered, inViewCount, active);
  assert.equal(ready.size, CCTV_READY_MAX_CAMERAS + 1);
  assert.ok(ready.has(active));
});

test('re-prioritizing on move: the new view leads the queue and placed cameras count as placed', () => {
  const records = catalog();
  // Drain started at Denpasar; the three in-view cameras are already placed.
  const placed = new Set(records.filter((r) => r.camera.id.startsWith('in-')));
  const queued = records.filter((r) => !placed.has(r));
  // Operator flies to London.
  const londonView = { ref: { lat: 51.5, lon: -0.12 }, rect: { west: -0.3, south: 51.4, east: 0.1, north: 51.6 } };
  const plan = planPlacement(records, queued, londonView);
  assert.equal(plan.queue[0].camera.id, 'london', 'the camera now in view is placed next');
  assert.equal(plan.queue.length, queued.length, 'every queued camera stays queued exactly once');
  assert.ok(plan.queue.every((r) => !placed.has(r)), 'placed cameras are not re-queued');
  assert.deepEqual([...plan.readySet].map((r) => r.camera.id), ['london']);

  // Back to Denpasar: the ready set is cameras already placed → ready immediately.
  const back = planPlacement(records, plan.queue, { ref: DENPASAR, rect: DENPASAR_RECT });
  const readiness = createPlacementReadiness(back.readySet, placed);
  assert.equal(readiness.total, 3);
  assert.equal(readiness.isReady(), true);
});

test('planning never changes which cameras exist (counts, detection, picker stay whole)', () => {
  const records = catalog();
  const before = records.map((r) => r.camera.id);
  const plan = planPlacement(records, records, { ref: DENPASAR, rect: DENPASAR_RECT });
  assert.deepEqual(records.map((r) => r.camera.id), before, 'the record list itself is not reordered');
  assert.equal(plan.queue.length, records.length);
  assert.deepEqual(new Set(plan.queue), new Set(records));
});
