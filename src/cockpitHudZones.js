/**
 * Cockpit HUD zone grid: one pure model of where every cockpit element sits,
 * mirroring the CSS in src/theme/cockpitLayout.css so overlaps can be asserted
 * without a browser. Keep the constants here and the CSS variables in sync.
 */

/** Shell rail geometry (src/theme/shell.css `#shell-rail`: left 12px, width 52px, z-index 119). */
export const SHELL_RAIL = Object.freeze({ left: 12, width: 52 });
/** Clear space kept between the rail's right edge and any cockpit element. */
export const RAIL_GAP_PX = 8;
/** Fallback for `--left-stack-x` when the shell is not mounted (rail 64px + 16px). */
export const DEFAULT_LEFT_STACK_X = 80;

const clamp = (min, value, max) => Math.min(max, Math.max(min, value));

/** Height of the vision navigator dock plus its gap to the position readout. */
const DOCK_BR_HEIGHT = 48;
/** Top of the HUD bottom corners and tallest scaled telemetry block (style.css `--cockpit-bottom-rail-safe`). */
const HUD_BLOCK_HEIGHT = 100;
const COLLAPSED_TAB = Object.freeze({ width: 36, height: 140 });

/**
 * Smallest `left` any left-side cockpit element may use so it clears the shell rail.
 * @param {{ leftStackX?: number }} [options] Resolved `--left-stack-x` in px, when known.
 * @returns {number} Rail right edge + gap, or the shell's own left-stack inset when larger.
 */
export function resolveRailSafeX({ leftStackX = DEFAULT_LEFT_STACK_X } = {}) {
  const railRight = SHELL_RAIL.left + SHELL_RAIL.width;
  return Math.max(Number(leftStackX) || 0, railRight + RAIL_GAP_PX);
}

/**
 * Whether a rect (or its `left`) starts clear of the shell rail.
 * @param {{ left: number }} rect
 * @param {number} railSafeX
 * @returns {boolean}
 */
export function clearsRail(rect, railSafeX) {
  return rect.left >= railSafeX && rect.left >= SHELL_RAIL.left + SHELL_RAIL.width;
}

/**
 * Whether two rects share area (touching edges do not count).
 * @param {{ left: number, top: number, right: number, bottom: number }} a
 * @param {{ left: number, top: number, right: number, bottom: number }} b
 * @returns {boolean}
 */
export function rectsIntersect(a, b) {
  return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
}

/**
 * Names of every pair of zones that overlap.
 * @param {Record<string, { left: number, top: number, right: number, bottom: number }>} zones
 * @returns {string[]} `"a|b"` pairs, empty when the layout is clean.
 */
export function findZoneIntersections(zones) {
  const names = Object.keys(zones);
  const pairs = [];
  for (let i = 0; i < names.length; i += 1) {
    for (let j = i + 1; j < names.length; j += 1) {
      if (rectsIntersect(zones[names[i]], zones[names[j]])) pairs.push(`${names[i]}|${names[j]}`);
    }
  }
  return pairs;
}

const box = (left, top, width, height) => ({ left, top, right: left + width, bottom: top + height });

/**
 * Zone rects for a viewport, in CSS px from the top-left.
 * @param {{ width: number, height: number }} viewport
 * @param {{ leftStackX?: number, docksExpanded?: boolean }} [options]
 * @returns {Record<string, { left: number, top: number, right: number, bottom: number }>}
 */
export function resolveCockpitZones({ width, height }, { leftStackX, docksExpanded = false } = {}) {
  const railSafeX = resolveRailSafeX({ leftStackX });
  const edgeX = clamp(16, width * 0.025, 40);
  const edgeTop = clamp(18, height * 0.03, 34);
  const hudTop = clamp(104, height * 0.13, 138);
  const hudBottom = clamp(84, height * 0.11, 118);
  const readoutBottom = clamp(22, height * 0.04, 42);
  const dockWidth = Math.min(340, width * 0.28);
  const dockMaxHeight = Math.min(height * 0.42, 410);
  const laneLeft = height - (hudBottom + HUD_BLOCK_HEIGHT);
  const laneRight = laneLeft - DOCK_BR_HEIGHT;
  const tabHeight = docksExpanded ? dockMaxHeight : COLLAPSED_TAB.height;
  const tabWidth = docksExpanded ? dockWidth : COLLAPSED_TAB.width;
  const rightEdge = width - edgeX;
  return {
    chip: box(railSafeX, edgeTop, 260, 28),
    resetRow: box(rightEdge - 250, edgeTop, 250, 32),
    utilityStrip: box(rightEdge - 160, edgeTop + 40, 160, 90),
    hudTopLeft: box(railSafeX, hudTop, 300, 120),
    hudBottomLeft: box(railSafeX, height - hudBottom - HUD_BLOCK_HEIGHT, 300, HUD_BLOCK_HEIGHT),
    hudBottomRight: box(rightEdge - 300, height - hudBottom - DOCK_BR_HEIGHT - HUD_BLOCK_HEIGHT, 300, HUD_BLOCK_HEIGHT),
    dockLeft: box(railSafeX, laneLeft - tabHeight, tabWidth, tabHeight),
    dockRight: box(docksExpanded ? rightEdge - tabWidth : width - tabWidth, laneRight - tabHeight, tabWidth, tabHeight),
    dockBottomRight: box(rightEdge - 160, height - readoutBottom - 36 - 40, 160, 40),
    positionReadout: box(rightEdge - 160, height - readoutBottom - 30, 160, 30),
    help: box(railSafeX, height - readoutBottom - 12, 120, 12),
  };
}
