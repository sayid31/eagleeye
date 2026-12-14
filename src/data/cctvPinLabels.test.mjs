import test from 'node:test';
import assert from 'node:assert/strict';
import { CCTV_PIN_NAME_LABEL_MAX } from './cctvPinConstants.js';
import { clusterPinCaption, clusterPinLabel, nameRect, pinNameText, pinRect, selectNameLabels } from './cctvPinLabels.js';

const VIEWPORT = { width: 1200, height: 800 };
const badge = (key, count, x, y, merged = 0) => ({
  key, label: key.toUpperCase(), count, merged, x, y, tier: count >= 50 ? 'large' : count >= 10 ? 'medium' : 'small',
});

test('name text adds +N for a merged badge', () => {
  assert.equal(pinNameText(badge('a', 5, 0, 0)), 'A');
  assert.equal(pinNameText(badge('a', 5, 0, 0, 2)), 'A +2');
});

test('the pin rectangle ends at its tip and the name rectangle starts right of the pin', () => {
  const b = badge('a', 60, 300, 300);
  assert.equal(pinRect(b).y + pinRect(b).h, 300);
  assert.ok(nameRect(b).x >= pinRect(b).x + pinRect(b).w);
});

test('only the largest groups are labelled, largest first', () => {
  const badges = Array.from({ length: CCTV_PIN_NAME_LABEL_MAX + 4 }, (_, i) => badge(`g${String(i).padStart(2, '0')}`, 100 - i, 100 + (i % 5) * 220, 100 + Math.floor(i / 5) * 250));
  const placed = selectNameLabels(badges, VIEWPORT);
  assert.equal(placed.length, CCTV_PIN_NAME_LABEL_MAX);
  assert.deepEqual(placed.map((b) => b.key), badges.slice(0, CCTV_PIN_NAME_LABEL_MAX).map((b) => b.key));
});

test('a label that would cover another pin is skipped, a lower-ranked clear one is kept', () => {
  const big = badge('big', 90, 200, 300);
  // Sits right where the big pin's name label would be drawn.
  const blocker = badge('blocker', 5, nameRect(big).x + 10, 300);
  const clear = badge('clear', 40, 800, 500);
  const placed = selectNameLabels([big, blocker, clear], VIEWPORT).map((b) => b.key);
  assert.ok(!placed.includes('big'));
  assert.ok(placed.includes('clear'));
});

test('a label overlapping an earlier kept label is skipped', () => {
  const first = badge('first', 90, 200, 300);
  const second = badge('second', 80, 200, 305);
  const placed = selectNameLabels([first, second], VIEWPORT).map((b) => b.key);
  assert.deepEqual(placed, ['first']);
});

test('a label that falls outside the viewport is skipped', () => {
  const edge = badge('edge', 90, VIEWPORT.width - 10, 300);
  assert.deepEqual(selectNameLabels([edge], VIEWPORT), []);
});

test('a cluster pin has no name label, a single camera keeps its name', () => {
  assert.equal(clusterPinLabel(108, { name: 'ATCS Gunung Agung' }), '');
  assert.equal(clusterPinLabel(1, { name: ' ATCS Gunung Agung ' }), 'ATCS Gunung Agung');
});

test('cluster pins are never picked for a name label, singletons are', () => {
  const cluster = { ...badge('c', 108, 300, 300), label: clusterPinLabel(108, { name: 'ATCS Gunung Agung' }) };
  const single = { ...badge('s', 1, 900, 500), label: clusterPinLabel(1, { name: 'Cam One' }) };
  const kept = selectNameLabels([cluster, single].filter((b) => b.label), VIEWPORT);
  assert.deepEqual(kept.map((b) => b.key), ['s']);
});

test('hover caption is the camera count only', () => {
  assert.equal(clusterPinCaption(108), '108 cameras');
  assert.equal(clusterPinCaption(1), '1 camera');
});
