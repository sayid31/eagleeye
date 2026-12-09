import test from 'node:test';
import assert from 'node:assert/strict';
import { nextDockState, railSafeX } from './cockpitDockModel.js';

const open = { contextCollapsed: false, signalCollapsed: false };

test('entry collapses both docks', () => {
  assert.deepEqual(nextDockState(open, { type: 'enter' }), { contextCollapsed: true, signalCollapsed: true });
});

test('opening contact collapses signals and vice versa', () => {
  const s = { contextCollapsed: true, signalCollapsed: false };
  assert.deepEqual(nextDockState(s, { type: 'expand', dock: 'context' }), { contextCollapsed: false, signalCollapsed: true });
  const c = { contextCollapsed: false, signalCollapsed: true };
  assert.deepEqual(nextDockState(c, { type: 'expand', dock: 'signal' }), { contextCollapsed: true, signalCollapsed: false });
});

test('collapsing the open dock leaves both closed', () => {
  const c = { contextCollapsed: false, signalCollapsed: true };
  assert.deepEqual(nextDockState(c, { type: 'collapse', dock: 'context' }), { contextCollapsed: true, signalCollapsed: true });
});

test('collapsing the closed dock does not open the other', () => {
  const c = { contextCollapsed: false, signalCollapsed: true };
  assert.deepEqual(nextDockState(c, { type: 'collapse', dock: 'signal' }), c);
});

test('railSafeX adds the gap and falls back when unmeasured', () => {
  assert.equal(railSafeX(72, 16), 88);
  assert.equal(railSafeX(0, 16), 80);
  assert.equal(railSafeX(NaN), 80);
});
