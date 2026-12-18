// An opened CCTV video screen never carries a camera-name label, in any frame
// state (live, loading, error, stalled): the screen has its own video / panel.

/**
 * Whether a camera's video screen is open (plane visible).
 * @param {{planeShown?: boolean}|null|undefined} runtime Projection runtime.
 * @returns {boolean}
 */
export function isScreenOpen(runtime) {
  return !!runtime?.planeShown;
}

/**
 * Drops the camera whose video screen is open; every other record is kept.
 * @param {Array<{projection?: object|null}>} records
 * @param {{projection?: object|null}|null} activeRecord Selected camera's record.
 * @returns {Array<object>} The same array when nothing is dropped.
 */
export function withoutOpenScreenRecord(records, activeRecord) {
  if (!activeRecord || !isScreenOpen(activeRecord.projection)) return records;
  return records.filter((record) => record !== activeRecord);
}
