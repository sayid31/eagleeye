// Pure model of the rail panels: at most one of them is open at a time.
// The six ids are the five panels the icon rail opens plus the palette tray
// (#control-panel: visual styles + map source). State is the list of open ids;
// every function returns a new list and never mutates its input.
// DOM glue lives in panelAdaptiveLayoutMixin.setPanelCollapsed (one choke
// point for every opener) and shellController (button state).

/** Rail panel ids, in rail order. `control-panel` is the palette tray. */
export const RAIL_PANEL_IDS = Object.freeze([
  'data-panel', 'cctv-panel', 'scene-panel', 'pp-toggles', 'global-context-panel', 'control-panel',
]);

/** @param {string} id @returns {boolean} Whether `id` is a rail panel. */
export function isRailPanel(id) {
  return RAIL_PANEL_IDS.includes(id);
}

/**
 * Open `id`. Every other open rail panel closes; ids outside the rail are kept.
 * @param {Iterable<string>} open currently open ids
 * @param {string} id panel to open
 * @returns {string[]} next open ids
 */
export function openRailPanel(open, id) {
  const current = [...open];
  if (!isRailPanel(id)) return current;
  return [...current.filter((entry) => !isRailPanel(entry)), id];
}

/**
 * Close `id`.
 * @param {Iterable<string>} open currently open ids
 * @param {string} id panel to close
 * @returns {string[]} next open ids
 */
export function closeRailPanel(open, id) {
  return [...open].filter((entry) => entry !== id);
}

/**
 * Open `id` if closed, close it if open.
 * @param {Iterable<string>} open currently open ids
 * @param {string} id panel to toggle
 * @returns {string[]} next open ids
 */
export function toggleRailPanel(open, id) {
  return [...open].includes(id) ? closeRailPanel(open, id) : openRailPanel(open, id);
}

/**
 * Rail panels that must close because `id` is about to open.
 * @param {string} id panel about to open
 * @param {Iterable<string>} open currently open ids
 * @returns {string[]} ids to close, in rail order
 */
export function railPanelsToClose(id, open) {
  if (!isRailPanel(id)) return [];
  const openSet = new Set(open);
  return RAIL_PANEL_IDS.filter((entry) => entry !== id && openSet.has(entry));
}
