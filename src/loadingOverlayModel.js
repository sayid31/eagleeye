/**
 * @file Pure state machine for the blocking "Loading data" overlay.
 *
 * It consumes the SAME layer summary as the top-centre loading chip
 * (`aggregateLayerLoading` in loadingFeedback.js) and only decides when the
 * overlay shows, collapses and hides. No DOM, no timers: the caller passes
 * the clock, so every transition is testable with a fake one.
 *
 * @module loadingOverlayModel
 */

/** @const {number} A first load must last this long before the overlay appears (no flash). */
export const OVERLAY_SHOW_DELAY_MS = 600;

/** @const {number} Once shown, the overlay stays at least this long. */
export const OVERLAY_MIN_VISIBLE_MS = 500;

/** @const {number} After this much continuous visibility the scrim is dropped. */
export const OVERLAY_COLLAPSE_AFTER_MS = 15000;

/**
 * Pick the layers that are loading their FIRST data. Periodic refreshes of an
 * enabled layer, layers being turned off and failed layers never count.
 * @param {{records?: object[]}} summary - `aggregateLayerLoading` result.
 * @returns {{id: string, label: string, note: string}[]} One row per first load.
 */
export function selectFirstLoads(summary) {
  return (summary?.records || [])
    .filter((record) => record.loading
      && !record.disabling
      && (record.lifecycleState === 'enabling' || !record.refresh)
      && !record.error && !record.unavailable && !record.keyRequired)
    .map((record) => ({ id: record.id, label: record.label, note: record.waitNote || '' }));
}

/** @returns {object} Idle overlay state. */
export function createLoadingOverlayState() {
  return {
    starts: {},
    rows: [],
    pendingSince: null,
    visibleSince: null,
    dismissed: false,
    holdRows: [],
  };
}

/**
 * Advance the overlay by one sample.
 * @param {object} previous - Prior state.
 * @param {{id: string, label: string, note: string}[]} rows - Current first loads.
 * @param {number} now - Clock sample in ms.
 * @param {{blocked?: boolean}} [context] - `blocked` is true during the splash or a modal dialog.
 * @returns {object} Next state.
 */
export function reduceLoadingOverlay(previous, rows, now, { blocked = false } = {}) {
  const state = previous || createLoadingOverlayState();
  const starts = {};
  for (const row of rows) starts[row.id] = state.starts[row.id] ?? now;

  if (!rows.length) {
    const holding = state.visibleSince !== null && !blocked
      && now - state.visibleSince < OVERLAY_MIN_VISIBLE_MS;
    if (holding) return { ...state, rows: [] };
    return createLoadingOverlayState();
  }

  const pendingSince = state.pendingSince ?? now;
  const next = { ...state, starts, rows, pendingSince, holdRows: rows };
  if (blocked || state.dismissed) return { ...next, visibleSince: null };
  if (state.visibleSince !== null) return next;
  return now - pendingSince >= OVERLAY_SHOW_DELAY_MS ? { ...next, visibleSince: now } : next;
}

/**
 * "Continue in background": hide until the batch goes idle.
 * @param {object} state - Current state.
 * @returns {object} State with the batch dismissed.
 */
export function dismissLoadingOverlay(state) {
  return { ...state, dismissed: true, visibleSince: null };
}

/**
 * Describe what to paint.
 * @param {object} state - Current state.
 * @param {number} now - Clock sample in ms.
 * @returns {null|{mode: 'blocking'|'compact', title: string, rows: {id: string, label: string, seconds: number, note: string}[], announcement: string}}
 *   null when the overlay is hidden.
 */
export function presentLoadingOverlay(state, now) {
  if (state.visibleSince === null) return null;
  const source = state.rows.length ? state.rows : state.holdRows;
  const rows = source.map((row) => ({
    id: row.id,
    label: row.label,
    seconds: Math.max(0, Math.floor((now - (state.starts[row.id] ?? now)) / 1000)),
    note: row.note ? row.note.charAt(0).toUpperCase() + row.note.slice(1) : '',
  }));
  const names = rows.map((row) => row.label).join(', ');
  const compact = now - state.visibleSince >= OVERLAY_COLLAPSE_AFTER_MS;
  return {
    mode: compact ? 'compact' : 'blocking',
    title: compact ? `Still loading: ${rows.map((row) => row.label).join(' · ')}` : 'Loading data',
    rows,
    announcement: `Loading data: ${names}`,
  };
}

/**
 * Ms until the next time-driven change (show, hold end, collapse, next
 * elapsed-seconds tick), so the caller arms ONE timeout instead of polling.
 * @param {object} state - Current state.
 * @param {number} now - Clock sample in ms.
 * @returns {number|null} Delay in ms, or null when nothing is time-driven.
 */
export function nextOverlayWakeMs(state, now) {
  const waits = [];
  if (state.visibleSince !== null) {
    waits.push(1000 - ((now - state.visibleSince) % 1000));
    if (!state.rows.length) waits.push(OVERLAY_MIN_VISIBLE_MS - (now - state.visibleSince));
    const collapseIn = OVERLAY_COLLAPSE_AFTER_MS - (now - state.visibleSince);
    if (collapseIn > 0) waits.push(collapseIn);
  } else if (state.pendingSince !== null && !state.dismissed && state.rows.length) {
    // Past the delay yet still hidden means the splash or a modal blocks it:
    // re-check once a second until it lifts.
    const left = OVERLAY_SHOW_DELAY_MS - (now - state.pendingSince);
    waits.push(left > 0 ? left : 1000);
  }
  if (!waits.length) return null;
  return Math.max(16, Math.ceil(Math.min(...waits)));
}
