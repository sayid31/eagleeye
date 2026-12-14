// Pure rules of the CCTV cluster pins: which icons they replace and their caption.
// No Cesium, no layer state.

/**
 * Whether a camera icon is replaced by its group badge.
 * @param {boolean} badgeMode
 * @param {string} cameraId
 * @param {Iterable<string|null|undefined>} exemptIds - Selected/active cameras, always drawn.
 * @returns {boolean}
 */
export function iconCollapsed(badgeMode, cameraId, exemptIds) {
  if (!badgeMode) return false;
  for (const id of exemptIds) if (id && id === cameraId) return false;
  return true;
}

/**
 * Ids of the cameras standing under a pin that shows a count (more than one camera).
 * @param {Iterable<{count: number, cameras: Array<{id: string}>}>} badges
 * @returns {Set<string>}
 */
export function clusteredCameraIds(badges) {
  const ids = new Set();
  for (const badge of badges) {
    if (badge.count > 1) for (const camera of badge.cameras) ids.add(camera.id);
  }
  return ids;
}

/**
 * Records that may carry a detection callout. In badge mode the pins carry the
 * text, so only the active camera keeps its callout, and not when a count pin
 * stands over it (the pin shows only its number).
 * @param {Array<{camera: {id: string}}>} records
 * @param {{badgeMode: boolean, activeRecord: object|null, clusteredIds: {has: (id: string) => boolean}}} state
 * @returns {Array<{camera: {id: string}}>}
 */
export function calloutRecords(records, { badgeMode, activeRecord, clusteredIds }) {
  if (!badgeMode) return records;
  return activeRecord && !clusteredIds.has(activeRecord.camera.id) ? [activeRecord] : [];
}

/**
 * Whether the ambient thumbnail cards may show: not while the group pins do
 * (they come back when the pins dissolve into individual cameras).
 * @param {boolean} badgeMode
 * @returns {boolean}
 */
export function ambientCardsAllowed(badgeMode) {
  return !badgeMode;
}
