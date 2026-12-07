import test from 'node:test';
import assert from 'node:assert/strict';
import { createLabelDeclutter } from './detectionLabelDeclutter.js';

const VIEWPORT = { width: 1920, height: 1080 };

function entry(key, x, y, opts = {}) {
  return {
    candidate: {
      key,
      priority: opts.priority ?? 50,
      centerDistance: opts.centerDistance ?? 0,
      avoidLabelOverlap: opts.optIn ?? true,
    },
    placement: { rect: { x, y, w: 150, h: 24 } },
    selected: opts.selected ?? true,
    temporalAlpha: 1,
  };
}

const keys = (entries) => entries.map((e) => e.candidate.key);

/** Fake dense corridor of CCTV callouts (example hosts/names only). */
function corridor(count, optIn) {
  const out = [];
  for (let i = 0; i < count; i++) {
    out.push(entry(`${optIn ? 'cctv' : 'flights'}:Tol Test KM ${i}`, 40 + i * 7, 200 + i * 2, { optIn, centerDistance: i }));
  }
  return out;
}

test('CCTV (opted-in) entries that overlap are dropped, nearest to center wins', () => {
  const entries = [entry('cctv:far', 100, 100, { centerDistance: 300 }), entry('cctv:near', 120, 105, { centerDistance: 10 })];
  const declutter = createLabelDeclutter();
  assert.deepEqual(keys(declutter.apply(entries, VIEWPORT)), ['cctv:near']);
});

test('non-CCTV sources are not filtered: same output as input for the same overlapping input', () => {
  const input = corridor(60, false);
  const expected = keys(input);
  const declutter = createLabelDeclutter();
  const out = declutter.apply(input, VIEWPORT);
  assert.deepEqual(keys(out), expected);
  assert.equal(out.length, 60);
});

test('mixed sources: non-opted entries stay and act as obstacles for CCTV labels', () => {
  const entries = [
    entry('cctv:under-aircraft', 105, 105, { centerDistance: 0 }),
    entry('flights:a', 100, 100, { optIn: false, centerDistance: 999 }),
    entry('flights:b', 110, 102, { optIn: false }),
    entry('cctv:clear', 800, 600),
  ];
  const out = createLabelDeclutter().apply(entries, VIEWPORT);
  assert.deepEqual(keys(out), ['flights:a', 'flights:b', 'cctv:clear']);
});

test('dense CCTV corridor leaves zero overlapping drawn labels', () => {
  const out = createLabelDeclutter().apply(corridor(120, true), VIEWPORT);
  assert.ok(out.length > 5 && out.length < 120);
  for (let i = 0; i < out.length; i++) {
    for (let j = i + 1; j < out.length; j++) {
      const a = out[i].placement.rect;
      const b = out[j].placement.rect;
      const overlap = a.x < b.x + b.w + 4 && a.x + a.w + 4 > b.x && a.y < b.y + b.h + 4 && a.y + a.h + 4 > b.y;
      assert.equal(overlap, false, `${out[i].candidate.key} overlaps ${out[j].candidate.key}`);
    }
  }
});

test('selected entries beat fading-out ones and higher semantic priority wins', () => {
  const entries = [
    entry('cctv:fading', 100, 100, { selected: false, centerDistance: 0 }),
    entry('cctv:low', 110, 100, { priority: 10, centerDistance: 0 }),
    entry('cctv:selected', 120, 100, { priority: 50, centerDistance: 500 }),
  ];
  assert.deepEqual(keys(createLabelDeclutter().apply(entries, VIEWPORT)), ['cctv:selected']);
});

test('stability: last frame winner keeps its label while a challenger drifts closer to center', () => {
  const declutter = createLabelDeclutter();
  const frame1 = [entry('cctv:a', 100, 100, { centerDistance: 50 }), entry('cctv:b', 130, 100, { centerDistance: 80 })];
  assert.deepEqual(keys(declutter.apply(frame1, VIEWPORT)), ['cctv:a']);
  // b is now nearer to center than a; without incumbency it would swap in.
  const frame2 = [entry('cctv:a', 101, 100, { centerDistance: 60 }), entry('cctv:b', 131, 100, { centerDistance: 40 })];
  assert.deepEqual(keys(declutter.apply(frame2, VIEWPORT)), ['cctv:a']);
  const fresh = createLabelDeclutter();
  const frame2Fresh = [entry('cctv:a', 101, 100, { centerDistance: 60 }), entry('cctv:b', 131, 100, { centerDistance: 40 })];
  assert.deepEqual(keys(fresh.apply(frame2Fresh, VIEWPORT)), ['cctv:b']);
});

test('stability: tiny camera movement does not change the winner set across frames', () => {
  const declutter = createLabelDeclutter();
  const first = keys(declutter.apply(corridor(120, true), VIEWPORT));
  for (let frame = 1; frame <= 20; frame++) {
    const jitter = (frame % 2 ? 0.4 : -0.4) * frame * 0.1;
    const moved = corridor(120, true);
    for (const e of moved) e.placement.rect = { ...e.placement.rect, x: e.placement.rect.x + jitter };
    assert.deepEqual(keys(declutter.apply(moved, VIEWPORT)), first, `frame ${frame}`);
  }
});

test('a label hidden by a winner returns once the winner leaves', () => {
  const declutter = createLabelDeclutter();
  assert.deepEqual(keys(declutter.apply([entry('cctv:a', 100, 100), entry('cctv:b', 110, 100)], VIEWPORT)), ['cctv:a']);
  assert.deepEqual(keys(declutter.apply([entry('cctv:b', 110, 100)], VIEWPORT)), ['cctv:b']);
});

test('empty and all-non-CCTV input are handled', () => {
  const declutter = createLabelDeclutter();
  assert.deepEqual(declutter.apply([], VIEWPORT), []);
  assert.equal(declutter.apply(corridor(5, false), VIEWPORT).length, 5);
});
