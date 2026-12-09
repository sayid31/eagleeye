/**
 * Pure state model for Cockpit's two docks (contact panel, briefing stream).
 * Kept free of DOM so the exclusivity rules are unit-testable.
 */

/** Clearance between the shell rail's right edge and the contact dock. */
export const COCKPIT_RAIL_GAP_PX = 16;

/** Rail width used when the rail is not measurable (hidden or not rendered). */
export const COCKPIT_RAIL_FALLBACK_WIDTH_PX = 64;

/**
 * Next dock state for an event. Docks start collapsed and at most one is open.
 *
 * @param {{ contextCollapsed: boolean, signalCollapsed: boolean }} state
 * @param {{ type: 'enter' } | { type: 'expand' | 'collapse', dock: 'context' | 'signal' }} event
 * @returns {{ contextCollapsed: boolean, signalCollapsed: boolean }}
 */
export function nextDockState(state, event) {
  if (event?.type === 'enter') return { contextCollapsed: true, signalCollapsed: true };
  if (event?.type === 'expand') {
    return {
      contextCollapsed: event.dock !== 'context',
      signalCollapsed: event.dock !== 'signal',
    };
  }
  if (event?.type === 'collapse') {
    return {
      contextCollapsed: event.dock === 'context' ? true : Boolean(state.contextCollapsed),
      signalCollapsed: event.dock === 'signal' ? true : Boolean(state.signalCollapsed),
    };
  }
  return { contextCollapsed: Boolean(state.contextCollapsed), signalCollapsed: Boolean(state.signalCollapsed) };
}

/**
 * X coordinate (px) that content must start at to clear the shell rail.
 *
 * @param {number} railWidthPx Measured rail width; non-positive uses the fallback.
 * @param {number} [gapPx]
 * @returns {number}
 */
export function railSafeX(railWidthPx, gapPx = COCKPIT_RAIL_GAP_PX) {
  const width = Number(railWidthPx);
  const rail = Number.isFinite(width) && width > 0 ? width : COCKPIT_RAIL_FALLBACK_WIDTH_PX;
  return rail + Math.max(0, Number(gapPx) || 0);
}
