import test from 'node:test';
import assert from 'node:assert/strict';
import { placeLabelsWithoutOverlap } from './detectionLabelCollision.js';

const rectOf = (c) => c.rect;
const run = (cands, extra = {}) => placeLabelsWithoutOverlap(cands, { rectFor: rectOf, gapPx: 4, ...extra });
const cand = (key, x, y, w = 100, h = 20) => ({ key, rect: { x, y, w, h } });

function countOverlaps(items, gap = 4) {
  let n = 0;
  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) {
      const a = items[i].rect;
      const b = items[j].rect;
      if (a.x < b.x + b.w + gap && a.x + a.w + gap > b.x
        && a.y < b.y + b.h + gap && a.y + a.h + gap > b.y) n++;
    }
  }
  return n;
}

/** Fake dense toll corridor: 120 labels along a diagonal line (fake names/coords). */
function corridor() {
  const out = [];
  for (let i = 0; i < 120; i++) {
    const km = 10 + Math.floor(i / 10);
    const metres = String((i % 10) * 100).padStart(3, '0');
    out.push({ key: `cctv:Tol Test KM ${km}+${metres}`, rect: { x: 40 + i * 7, y: 200 + i * 2, w: 150, h: 24 } });
  }
  return out;
}

test('dense corridor: old behaviour overlaps heavily, placed set has zero overlaps', () => {
  const input = corridor();
  const before = countOverlaps(input);
  const { placed, skippedIds } = run(input, { viewport: { width: 1920, height: 1080 } });
  const after = countOverlaps(placed);
  console.log(`corridor overlap pairs before=${before} after=${after} placed=${placed.length} skipped=${skippedIds.length}`);
  assert.ok(before > 500, `expected many overlaps without the pass, got ${before}`);
  assert.equal(after, 0);
  assert.equal(placed.length + skippedIds.length, input.length);
  assert.ok(placed.length > 5);
});

test('empty input and missing candidates return empty results', () => {
  assert.deepEqual(run([]), { placed: [], skippedIds: [] });
  assert.deepEqual(run(null), { placed: [], skippedIds: [] });
});

test('priority order is respected: the first candidate always wins', () => {
  const { placed, skippedIds } = run([cand('selected', 50, 50), cand('b', 60, 55), cand('c', 70, 50)]);
  assert.deepEqual(placed.map((c) => c.key), ['selected']);
  assert.deepEqual(skippedIds, ['b', 'c']);
});

test('gap: exact-touching rects collide, distance == gap does not, distance < gap does', () => {
  assert.equal(run([cand('a', 0, 0), cand('b', 100, 0)]).placed.length, 1);
  assert.equal(run([cand('a', 0, 0), cand('b', 103, 0)]).placed.length, 1);
  assert.equal(run([cand('a', 0, 0), cand('b', 104, 0)]).placed.length, 2);
  assert.equal(run([cand('a', 0, 0), cand('b', 100, 0)], { gapPx: 0 }).placed.length, 2);
});

test('identical rects keep only the first', () => {
  const { placed, skippedIds } = run([cand('a', 10, 10), cand('b', 10, 10), cand('c', 10, 10)]);
  assert.deepEqual(placed.map((c) => c.key), ['a']);
  assert.deepEqual(skippedIds, ['b', 'c']);
});

test('huge label blocks small ones it covers, spanning many grid cells', () => {
  const huge = cand('huge', 0, 0, 1500, 900);
  const smalls = [cand('s1', 700, 400, 40, 10), cand('s2', 1400, 800, 40, 10), cand('far', 1600, 950, 40, 10)];
  const viewport = { width: 1920, height: 1080 };
  const hugeFirst = run([huge, ...smalls], { viewport });
  assert.deepEqual(hugeFirst.placed.map((c) => c.key), ['huge', 'far']);
  assert.deepEqual(hugeFirst.skippedIds, ['s1', 's2']);
  const smallFirst = run([...smalls, huge], { viewport });
  assert.deepEqual(smallFirst.placed.map((c) => c.key), ['s1', 's2', 'far']);
});

test('result is deterministic for ties and for repeated calls', () => {
  const input = corridor();
  const a = run(input).placed.map((c) => c.key);
  const b = run(input).placed.map((c) => c.key);
  assert.deepEqual(a, b);
  const tie = [cand('x', 0, 0), cand('y', 0, 0)];
  assert.deepEqual(run(tie).placed.map((c) => c.key), ['x']);
});

test('reserved obstacles, viewport edges and invalid rects skip candidates', () => {
  const reserved = [{ x: 0, y: 0, w: 200, h: 50 }];
  const viewport = { width: 500, height: 300 };
  const { placed, skippedIds } = run([
    cand('hud', 50, 10),
    cand('ok', 250, 100),
    cand('edge', 450, 100),
    { key: 'nan', rect: { x: NaN, y: 0, w: 10, h: 10 } },
    { key: 'nullrect', rect: null },
  ], { reserved, viewport });
  assert.deepEqual(placed.map((c) => c.key), ['ok']);
  assert.deepEqual(skippedIds, ['hud', 'edge', 'nan', 'nullrect']);
});

test('snapPx grows rects outward so sub-pixel drift does not change the verdict', () => {
  const verdict = (dx) => run([cand('a', 0, 0), cand('b', 104 + dx, 0)], { snapPx: 4 }).placed.length;
  assert.equal(verdict(0), 2);
  assert.equal(verdict(0.4), 2);
  assert.equal(verdict(-0.4), 1);
  assert.equal(run([cand('a', 0.5, 0), cand('b', 104, 0)], { snapPx: 4 }).placed.length, 1);
});

test('out object is reused and cleared between calls', () => {
  const out = { placed: [], skippedIds: [] };
  placeLabelsWithoutOverlap([cand('a', 0, 0), cand('b', 0, 0)], { rectFor: rectOf, out });
  const second = placeLabelsWithoutOverlap([cand('c', 0, 0)], { rectFor: rectOf, out });
  assert.equal(second, out);
  assert.deepEqual(out.placed.map((c) => c.key), ['c']);
  assert.deepEqual(out.skippedIds, []);
});

test('grid growth: many placed rects stay correct', () => {
  const many = [];
  for (let i = 0; i < 700; i++) many.push(cand(`k${i}`, (i % 35) * 54, Math.floor(i / 35) * 30, 50, 20));
  const { placed } = run(many, { viewport: { width: 1920, height: 700 } });
  assert.equal(placed.length, 700);
  assert.equal(countOverlaps(placed), 0);
});
