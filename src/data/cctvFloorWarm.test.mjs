// src/data/cctvFloorWarm.test.mjs — batched floor-height warm-up for the CCTV drain.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  CCTV_FLOOR_WARM_BATCH,
  nextFloorWarmBatch,
  visitWarmsOwnFloor,
  warmFloorBatch,
} from './cctvFloorWarm.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const rec = (i) => ({ camera: { id: `c${i}`, lat: -8.6 + i * 0.002, lon: 115.2 } });
const quiet = async (fn) => {
  const warn = console.warn;
  console.warn = () => {};
  try { return await fn(); } finally { console.warn = warn; }
};

test('the batch never exceeds the route chunk and the terrain client sends it as one request', () => {
  assert.equal(CCTV_FLOOR_WARM_BATCH, 200);
  // terrainHeights.js chunks at 200 points per request; one batch = one request.
  const client = fs.readFileSync(path.join(HERE, 'terrainHeights.js'), 'utf8');
  assert.match(client, /const CHUNK_SIZE = 200;/);
  // The route accepts far more (2,000), so no server change is needed.
  const route = fs.readFileSync(path.join(HERE, 'terrainHeightsPlugin.mjs'), 'utf8');
  assert.match(route, /const MAX_POINTS = 2000;/);
});

test('a full drain splits into ≤limit chunks covering every queued record once', () => {
  const queue = Array.from({ length: 3106 }, (_, i) => rec(i));
  const warmState = new Map();
  const batches = [];
  // Simulate the drain: warm when the head is cold, place 4, repeat.
  while (queue.length) {
    const batch = nextFloorWarmBatch(queue, warmState);
    if (batch.length) {
      batches.push(batch);
      for (const r of batch) warmState.set(r, 'ok');
    }
    queue.splice(0, 4);
  }
  assert.ok(batches.every((b) => b.length <= CCTV_FLOOR_WARM_BATCH));
  assert.equal(batches.length, Math.ceil(3106 / CCTV_FLOOR_WARM_BATCH), '16 requests instead of ~1,500');
  const covered = batches.flat();
  assert.equal(covered.length, 3106);
  assert.equal(new Set(covered).size, 3106, 'no record is warmed twice');
});

test('only records being placed now are included, head first, already-covered ones skipped', () => {
  const all = Array.from({ length: 10 }, (_, i) => rec(i));
  const queue = all.slice(0, 6); // records 6..9 are not queued (placed or not in this drain)
  const warmState = new Map([[all[1], 'ok'], [all[2], 'pending']]);
  const batch = nextFloorWarmBatch(queue, warmState, { limit: 3 });
  assert.deepEqual(batch.map((r) => r.camera.id), ['c0', 'c3', 'c4']);
  assert.ok(batch.every((r) => queue.includes(r)));
  // A covered lookahead window starts nothing.
  const covered = new Map(queue.slice(0, 4).map((r) => [r, 'ok']));
  assert.deepEqual(nextFloorWarmBatch(queue, covered, { lookahead: 4 }), []);
  assert.deepEqual(nextFloorWarmBatch([], new Map()), []);
});

test('a successful batch resolves every point in one call and marks the records ok', async () => {
  const records = Array.from({ length: 5 }, (_, i) => rec(i));
  const warmState = new Map();
  const calls = [];
  const warm = new Set();
  const result = await warmFloorBatch(records, {
    warmState,
    resolve: async (points) => { calls.push(points); for (const p of points) warm.add(`${p.lat},${p.lon}`); },
    isWarm: (lat, lon) => warm.has(`${lat},${lon}`),
  });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].length, 5);
  assert.deepEqual(result, { ok: 5, failed: 0 });
  assert.ok(records.every((r) => warmState.get(r) === 'ok'));
  assert.ok(records.every((r) => visitWarmsOwnFloor(warmState.get(r)) === false), 'no per-camera request');
});

test('records are pending while the batch is in flight, so visits do not send their own', async () => {
  const records = [rec(0), rec(1)];
  const warmState = new Map();
  let release;
  const pending = warmFloorBatch(records, {
    warmState,
    resolve: () => new Promise((r) => { release = r; }),
    isWarm: () => true,
  });
  assert.equal(warmState.get(records[0]), 'pending');
  assert.equal(visitWarmsOwnFloor(warmState.get(records[0])), false);
  release();
  await pending;
  assert.equal(warmState.get(records[0]), 'ok');
});

test('batch failure falls back to the per-camera warm for the affected records', async () => {
  const records = [rec(0), rec(1), rec(2)];
  // Partial: the resolver answers, but one cell stays cold (proxy omitted it).
  const partial = new Map();
  await warmFloorBatch(records, {
    warmState: partial,
    resolve: async () => {},
    isWarm: (lat) => lat !== records[1].camera.lat,
  });
  assert.deepEqual(records.map((r) => partial.get(r)), ['ok', 'failed', 'ok']);
  assert.equal(visitWarmsOwnFloor(partial.get(records[1])), true);

  // Total: the request throws — every record warms itself on its visit.
  const total = new Map();
  const result = await quiet(() => warmFloorBatch(records, {
    warmState: total,
    resolve: async () => { throw new Error('proxy down'); },
    isWarm: () => true,
  }));
  assert.deepEqual(result, { ok: 0, failed: 3 });
  assert.ok(records.every((r) => visitWarmsOwnFloor(total.get(r))));
  assert.equal(visitWarmsOwnFloor(undefined), true, 'an uncovered record keeps the old behaviour');
});

test('the drain passes the batch state to updateRecordGeometry instead of warming each camera', () => {
  const queueSource = fs.readFileSync(path.join(HERE, 'cctvGeometryQueue.js'), 'utf8');
  assert.match(queueSource, /updateRecordGeometry\(record, \{ warmFloor: visitWarmsOwnFloor\(S\._geoFloorWarm\.get\(record\)\) \}\)/);
  assert.match(queueSource, /kickFloorWarm\(\);/);
  const geometrySource = fs.readFileSync(path.join(HERE, 'cctvGeometry.js'), 'utf8');
  assert.match(geometrySource, /if \(options\.warmFloor !== false\) warmGroundFloor\(\[point\]\);/);
});
