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
 * Whether a group pin stands for the given camera.
 * @param {{cameras: Array<{id: string}>}} badge
 * @param {string|null|undefined} cameraId
 * @returns {boolean}
 */
export function badgeHoldsCamera(badge, cameraId) {
  return Boolean(cameraId) && badge.cameras.some((camera) => camera.id === cameraId);
}

/**
 * Whether a screen point lies within `radiusPx` of any of the given pin points.
 * @param {{x: number, y: number}} point
 * @param {Array<{x: number, y: number}>} pins
 * @param {number} radiusPx
 * @returns {boolean}
 */
export function nearAnyPin(point, pins, radiusPx) {
  return pins.some((pin) => Math.hypot(pin.x - point.x, pin.y - point.y) <= radiusPx);
}

/**
 * Records that may carry a detection callout. A camera under a drawn count pin
 * never has one (the pin shows only its number): it is dropped by cluster
 * membership (`clusteredIds`) or by `underPin`, a live check of the pins as
 * drawn that holds in every mode, also while the pins are stale mid-flight. In
 * badge mode the pins carry the text, so only the active camera keeps a callout.
 * @param {Array<{camera: {id: string}}>} records
 * @param {{badgeMode: boolean, activeRecord: object|null, clusteredIds: {has: (id: string) => boolean}, underPin?: (record: object) => boolean}} state
 * @returns {Array<{camera: {id: string}}>}
 */
export function calloutRecords(records, { badgeMode, activeRecord, clusteredIds, underPin = () => false }) {
  const covered = (record) => clusteredIds.has(record.camera.id) || underPin(record);
  if (badgeMode) return activeRecord && !covered(activeRecord) ? [activeRecord] : [];
  const visible = records.filter((record) => !covered(record));
  return visible.length === records.length ? records : visible;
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
