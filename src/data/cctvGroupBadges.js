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
 * Whether the ambient thumbnail cards may show: not while the group pins do
 * (they come back when the pins dissolve into individual cameras).
 * @param {boolean} badgeMode
 * @returns {boolean}
 */
export function ambientCardsAllowed(badgeMode) {
  return !badgeMode;
}

/** Badge caption: "<label> · <count>". */
export function badgeCaption(label, count) {
  return `${label} · ${count}`;
}
