/**
 * Pure state model for Cockpit's two accordion docks (contact panel, briefing stream).
 * Kept free of DOM so the exclusivity rules are unit-testable.
 */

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
