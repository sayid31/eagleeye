import assert from 'node:assert/strict';
import test from 'node:test';
import {
  RAIL_GAP_PX,
  SHELL_RAIL,
  clearsRail,
  findZoneIntersections,
  rectsIntersect,
  resolveCockpitZones,
  resolveRailSafeX,
} from './cockpitHudZones.js';

const RAIL_RIGHT = SHELL_RAIL.left + SHELL_RAIL.width;
const VIEWPORTS = [[1366, 768], [1512, 790], [1920, 1080]];

test('resolveRailSafeX clears the rail right edge plus the gap for any left-stack inset', () => {
  for (const leftStackX of [0, 40, 52, 64, 80, 120]) {
    assert.ok(resolveRailSafeX({ leftStackX }) >= RAIL_RIGHT + RAIL_GAP_PX, `leftStackX ${leftStackX}`);
  }
  assert.equal(resolveRailSafeX(), 80);
  assert.equal(resolveRailSafeX({ leftStackX: 120 }), 120);
});

test('a dock rect that starts left of the rail is rejected', () => {
  const railSafeX = resolveRailSafeX();
  assert.equal(clearsRail({ left: RAIL_RIGHT - 1 }, railSafeX), false);
  assert.equal(clearsRail({ left: 24 }, railSafeX), false);
  assert.equal(clearsRail({ left: railSafeX }, railSafeX), true);
});

test('every left-side zone starts at or right of the rail-safe x', () => {
  for (const [width, height] of VIEWPORTS) {
    const zones = resolveCockpitZones({ width, height });
    for (const name of ['chip']) {
      assert.ok(clearsRail(zones[name], resolveRailSafeX()), `${name} at ${width}x${height}`);
    }
  }
});

test('rectsIntersect ignores touching edges and detects shared area', () => {
  const a = { left: 0, top: 0, right: 10, bottom: 10 };
  assert.equal(rectsIntersect(a, { left: 10, top: 0, right: 20, bottom: 10 }), false);
  assert.equal(rectsIntersect(a, { left: 9, top: 9, right: 20, bottom: 20 }), true);
});

test('no two zones intersect, with the accordion column at full height, at common desktop sizes', () => {
  for (const [width, height] of VIEWPORTS) {
    const zones = resolveCockpitZones({ width, height });
    assert.deepEqual(findZoneIntersections(zones), [], `${width}x${height}`);
  }
});

test('the removed HUD corner readouts, strip and hint own no zone', () => {
  const zones = resolveCockpitZones({ width: 1512, height: 790 });
  for (const name of ['hudTopLeft', 'hudBottomLeft', 'hudBottomRight', 'utilityStrip', 'help']) {
    assert.equal(name in zones, false, name);
  }
  assert.ok(zones.accordion.top >= zones.resetRow.bottom, 'accordion sits under RESET / EXIT');
  assert.equal(zones.accordion.right, zones.resetRow.right);
  assert.ok(zones.accordion.bottom <= zones.dockBottomRight.top, 'accordion ends above the vision navigator');
  for (const name of ['dockLeft', 'dockRight', 'dockCards']) assert.equal(name in zones, false, name);
});
