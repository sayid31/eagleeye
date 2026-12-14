import { afterEach, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { panelAdaptiveLayoutMixin } from '../panelAdaptiveLayoutMixin.js';
import { setPanelOpen } from '../voice/gevActionsLayers.js';
import { RAIL_PANEL_IDS } from './railPanelModel.js';
import { RAIL_PANELS_CHANGED_EVENT } from './railPanelExclusive.js';

const savedGlobals = {};

function fakePanel(id) {
  const classes = new Set(['collapsed']);
  return {
    id,
    classList: {
      contains: (name) => classes.has(name),
      add: (...names) => names.forEach((n) => classes.add(n)),
      remove: (...names) => names.forEach((n) => classes.delete(n)),
      toggle: (name, force) => (force ? classes.add(name) : classes.delete(name)),
    },
  };
}

/** A StyleManager stand-in running the real setPanelCollapsed over fake panels. */
function makeHost() {
  const panels = new Map([...RAIL_PANEL_IDS, 'radio-panel'].map((id) => [id, fakePanel(id)]));
  globalThis.document = { getElementById: (id) => panels.get(id) || null };
  const events = [];
  globalThis.window = { dispatchEvent: (event) => events.push(event.type) };
  globalThis.requestAnimationFrame = () => 0;
  const host = {
    cockpitView: null,
    _leftPanelStack: null,
    _rightPanelStack: null,
    shareLinkManager: { claimRestoreLane() {}, onPanelStateChange() {} },
    setPanelCollapsed: panelAdaptiveLayoutMixin.setPanelCollapsed,
    _syncPanelCollapseButton() {},
    _savePanelCollapsedState() {},
    _layoutRightPanels() {},
    _scheduleLeftPanelLayout() {},
    _scheduleRightPanelLayout() {},
    _syncCctvPanelViewport() {},
    _updateCommandDockTrayStack() {},
  };
  const open = () => RAIL_PANEL_IDS.filter((id) => !panels.get(id).classList.contains('collapsed'));
  return { host, panels, open, events };
}

beforeEach(() => {
  for (const key of ['document', 'window', 'requestAnimationFrame']) savedGlobals[key] = globalThis[key];
});
afterEach(() => {
  for (const [key, value] of Object.entries(savedGlobals)) {
    if (value === undefined) delete globalThis[key];
    else globalThis[key] = value;
  }
});

test('opening each rail panel leaves exactly that one open, whatever was open before', () => {
  for (const first of RAIL_PANEL_IDS) {
    for (const second of RAIL_PANEL_IDS) {
      const { host, open } = makeHost();
      host.setPanelCollapsed(first, false, { explicit: true });
      host.setPanelCollapsed(second, false, { explicit: true });
      assert.deepEqual(open(), [second], `${first} then ${second}`);
    }
  }
});

test('the palette tray and the View panel never coexist; context replaces layers', () => {
  const { host, open } = makeHost();
  host.setPanelCollapsed('control-panel', false, { explicit: true });
  host.setPanelCollapsed('pp-toggles', false, { explicit: true });
  assert.deepEqual(open(), ['pp-toggles']);
  host.setPanelCollapsed('data-panel', false, { explicit: true });
  host.setPanelCollapsed('global-context-panel', false, { explicit: true });
  assert.deepEqual(open(), ['global-context-panel']);
});

test('a non-explicit open (hover, code) is exclusive too', () => {
  const { host, open } = makeHost();
  host.setPanelCollapsed('cctv-panel', false, { explicit: true });
  host.setPanelCollapsed('control-panel', false);
  assert.deepEqual(open(), ['control-panel']);
});

test('closing a panel opens nothing else, and a restore does not close its siblings', () => {
  const { host, open } = makeHost();
  host.setPanelCollapsed('data-panel', false, { explicit: true });
  host.setPanelCollapsed('data-panel', true, { explicit: true });
  assert.deepEqual(open(), []);
  host.setPanelCollapsed('data-panel', false, { restore: true, persist: false, syncShare: false });
  host.setPanelCollapsed('scene-panel', false, { restore: true, persist: false, syncShare: false });
  assert.deepEqual(open(), ['data-panel', 'scene-panel']);
});

test('the palette tray closes when another rail panel opens; context has no cockpit exemption', () => {
  const { host, open } = makeHost();
  host.setPanelCollapsed('control-panel', false, { explicit: true });
  host.setPanelCollapsed('data-panel', false, { explicit: true });
  assert.deepEqual(open(), ['data-panel']);
  host.setPanelCollapsed('control-panel', false, { explicit: true });
  host.setPanelCollapsed('global-context-panel', false, { explicit: true });
  assert.deepEqual(open(), ['global-context-panel']);

  const cockpit = makeHost();
  cockpit.host.cockpitView = { active: true, contextCollapsed: false, setContextCollapsed() {} };
  cockpit.host.setPanelCollapsed('global-context-panel', false, { explicit: true });
  cockpit.host.setPanelCollapsed('scene-panel', false, { explicit: true });
  // The rail is hidden in Cockpit, so Context is an ordinary rail panel there.
  assert.deepEqual(cockpit.open(), ['scene-panel']);
});

test('voice set_panel_open goes through the exclusive path', () => {
  const { host, open } = makeHost();
  setPanelOpen(host, 'data-panel', true);
  setPanelOpen(host, 'pp-toggles', true);
  assert.deepEqual(open(), ['pp-toggles']);
  setPanelOpen(host, 'control-panel', true);
  assert.deepEqual(open(), ['control-panel']);
  setPanelOpen(host, 'control-panel', false);
  assert.deepEqual(open(), []);
});

test('every panel change tells the rail to re-read its buttons', () => {
  const { host, events } = makeHost();
  host.setPanelCollapsed('cctv-panel', false, { explicit: true });
  assert.ok(events.includes(RAIL_PANELS_CHANGED_EVENT));
});
