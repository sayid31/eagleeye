import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { resolveLeftStackBottomBoundary } from './panelStackLayout.js';

const read = (...parts) => fs.readFileSync(new URL(parts.join('/'), import.meta.url), 'utf8');
const css = read('..', 'style.css');
const layoutCss = read('theme', 'cockpitLayout.css');
const mixin = read('panelAdaptiveLayoutMixin.js');

test('rail panels (Data Layers, ...) keep a usable corridor in Cockpit: no HUD readout stays a left-stack obstacle', () => {
  // Symptom: a rail menu opened as a one-line bar. Cause: `.hud-left-edge`
  // (rotated COLL/ONA readout, vertically centred at the rail-safe x) and the
  // HUD corners are in LEFT_STACK_OBSTACLE_SELECTOR, so the corridor between the
  // top-left readout's bottom and the edge readout's top collapsed below the
  // lane minimum. The layout pass skips display:none obstacles, so removing
  // them from the cockpit is the fix at the cause.
  const leftObstacles = mixin.match(/const LEFT_STACK_OBSTACLE_SELECTOR = \[([\s\S]*?)\]\.join/)[1];
  const hidden = layoutCss.match(/body\.cockpit-mode #intel-hud :is\(([^)]*)\) \{ display: none; \}/);
  assert.ok(hidden, 'cockpit rule hiding the HUD readouts is missing');
  for (const readout of ['hud-top-left', 'hud-top-right', 'hud-bottom-left', 'hud-bottom-right', 'hud-left-edge', 'hud-right-edge']) {
    assert.match(hidden[1], new RegExp(`\\.${readout}\\b`), `${readout} must be hidden in the cockpit`);
    if (leftObstacles.includes(`#intel-hud .${readout}`)) {
      assert.ok(hidden[1].includes(`.${readout}`), `${readout} is a layout obstacle and must not stay rendered`);
    }
  }
  assert.doesNotMatch(css, /body\.cockpit-mode #intel-hud \.hud-(?:left|right)-edge \{/);
  // The numbers of the failing layout at 1440x900: edge readout top ~340,
  // top-left readout bottom ~232 (obstacle gap 1.2vh).
  const viewportHeight = 900;
  const safeGap = viewportHeight * 0.012;
  const minimumLane = viewportHeight * 0.16;
  const laneBase = viewportHeight * 0.96;
  const squashed = resolveLeftStackBottomBoundary({ baseBottom: laneBase, obstacles: [{ top: 340 }], safeGap })
    - (232 + safeGap);
  const cleared = resolveLeftStackBottomBoundary({ baseBottom: laneBase, obstacles: [], safeGap })
    - viewportHeight * 0.26;
  assert.ok(squashed < minimumLane, 'with the readouts the corridor is a one-line bar');
  assert.ok(cleared > minimumLane * 3, 'without them the corridor holds a full panel');
});
