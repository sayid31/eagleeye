// DOM glue for the rail-panel model: every opener reaches it through
// setPanelCollapsed, so rail buttons, voice, CCTV, scenes, the first-run
// launcher, Radio and tracking all close the other rail panels the same way.
import { RAIL_PANEL_IDS, railPanelsToClose } from './railPanelModel.js';

/** Fired on `window` after a panel opens or closes; the rail re-reads button state. */
export const RAIL_PANELS_CHANGED_EVENT = 'gev:rail-panels-changed';

/**
 * Close every other open rail panel because `panelId` is about to open.
 * A pinned palette tray stays (pinning is an explicit keep-open), and in
 * Cockpit the context panel stays (it is the cockpit strip, which has its own
 * collapse rule).
 * @param {{setPanelCollapsed: Function, cockpitView?: {active?: boolean}}} host panel owner
 * @param {string} panelId panel about to open
 * @param {{persist?: boolean, syncShare?: boolean}} [options] forwarded to each close
 * @returns {string[]} ids that were closed
 */
export function closeOtherRailPanels(host, panelId, { persist, syncShare } = {}) {
  const open = RAIL_PANEL_IDS.filter((id) => {
    const el = document.getElementById(id);
    return el && !el.classList.contains('collapsed');
  });
  const closed = [];
  for (const id of railPanelsToClose(panelId, open)) {
    const el = document.getElementById(id);
    if (id === 'control-panel' && el.classList.contains('dock-pinned')) continue;
    if (id === 'global-context-panel' && host.cockpitView?.active) continue;
    host.setPanelCollapsed(id, true, { explicit: true, persist, syncShare });
    closed.push(id);
  }
  return closed;
}

/** Tell the rail that panel state changed. */
export function announceRailPanelsChanged() {
  if (typeof window === 'undefined' || typeof CustomEvent === 'undefined') return;
  window.dispatchEvent(new CustomEvent(RAIL_PANELS_CHANGED_EVENT));
}
