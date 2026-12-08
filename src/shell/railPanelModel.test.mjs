import test from 'node:test';
import assert from 'node:assert/strict';
import {
  RAIL_PANEL_IDS, closeRailPanel, isRailPanel, openRailPanel, railPanelsToClose, toggleRailPanel,
} from './railPanelModel.js';

const railOpen = (state) => state.filter(isRailPanel);

test('the palette tray is one of the rail panels', () => {
  assert.equal(RAIL_PANEL_IDS.length, 6);
  assert.ok(isRailPanel('control-panel'));
  assert.ok(!isRailPanel('radio-panel'));
});

test('opening any id closes every other, for every ordered pair (palette included)', () => {
  for (const first of RAIL_PANEL_IDS) {
    for (const second of RAIL_PANEL_IDS) {
      const state = openRailPanel(openRailPanel([], first), second);
      assert.deepEqual(state, [second], `${first} then ${second}`);
    }
  }
});

test('opening is idempotent', () => {
  for (const id of RAIL_PANEL_IDS) {
    const once = openRailPanel(['scene-panel'], id);
    assert.deepEqual(openRailPanel(once, id), once);
  }
});

test('close removes only that panel; toggle flips it', () => {
  assert.deepEqual(closeRailPanel(['pp-toggles'], 'pp-toggles'), []);
  assert.deepEqual(closeRailPanel(['pp-toggles'], 'data-panel'), ['pp-toggles']);
  assert.deepEqual(toggleRailPanel([], 'control-panel'), ['control-panel']);
  assert.deepEqual(toggleRailPanel(['control-panel'], 'control-panel'), []);
  assert.deepEqual(toggleRailPanel(['control-panel'], 'pp-toggles'), ['pp-toggles']);
});

test('panels outside the rail are never opened by, nor closed by, the model', () => {
  assert.deepEqual(openRailPanel(['radio-panel'], 'data-panel'), ['radio-panel', 'data-panel']);
  assert.deepEqual(openRailPanel(['data-panel'], 'radio-panel'), ['data-panel']);
  assert.deepEqual(railPanelsToClose('radio-panel', ['data-panel']), []);
});

test('at most one rail panel is open after any sequence of operations', () => {
  const ops = [openRailPanel, closeRailPanel, toggleRailPanel];
  let seed = 7;
  const next = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
  let state = [];
  for (let step = 0; step < 500; step += 1) {
    state = ops[next(ops.length)](state, RAIL_PANEL_IDS[next(RAIL_PANEL_IDS.length)]);
    assert.ok(railOpen(state).length <= 1, `step ${step}: ${state}`);
  }
});

test('railPanelsToClose lists the other open rail panels in rail order, the palette tray included', () => {
  assert.deepEqual(
    railPanelsToClose('pp-toggles', ['control-panel', 'data-panel', 'global-context-panel']),
    ['data-panel', 'global-context-panel', 'control-panel'],
  );
  assert.deepEqual(railPanelsToClose('control-panel', ['pp-toggles']), ['pp-toggles']);
  assert.deepEqual(railPanelsToClose('data-panel', []), []);
  assert.deepEqual(railPanelsToClose('data-panel', ['data-panel']), []);
});
