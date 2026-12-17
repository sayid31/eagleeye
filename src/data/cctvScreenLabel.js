// Name label of the CCTV video screen: shown only while the screen has no live
// picture. A screen showing live frames already carries the camera name in its
// own video / panel, so the label would only sit over the picture.

import { CCTV_PROJECTION_OVERLAY_SOURCE_ID, CCTV_PROJECTION_OVERLAY_SOURCE_OPTIONS } from './cctvConstants.js';
import { S } from './cctvState.js';

/**
 * Whether a camera's video screen is open AND showing live frames (plane
 * visible, last paint was a real frame, not the loading / error / stalled
 * placeholder). Only then are the camera's name labels redundant.
 * @param {{planeShown?: boolean, liveFrames?: boolean}|null|undefined} runtime Projection runtime.
 * @returns {boolean}
 */
export function isScreenShowingLive(runtime) {
  return !!(runtime?.planeShown && runtime.liveFrames);
}

/**
 * Drops the camera whose open screen shows live frames; every other record is kept.
 * @param {Array<{projection?: object|null}>} records
 * @param {{projection?: object|null}|null} activeRecord Selected camera's record.
 * @returns {Array<object>} The same array when nothing is dropped.
 */
export function withoutLiveScreenRecord(records, activeRecord) {
  if (!activeRecord || !isScreenShowingLive(activeRecord.projection)) return records;
  return records.filter((record) => record !== activeRecord);
}

/** Clear the monitor-plane label source and ownership marker. */
export function clearProjectionOverlay() {
  S._cctvOverlayHost.clearSource(CCTV_PROJECTION_OVERLAY_SOURCE_ID);
  S._cctvOverlayHost.setVisible(CCTV_PROJECTION_OVERLAY_SOURCE_ID, false);
  S._projectionOverlayOwnerId = null;
}

/**
 * Brings the plane's shared-host label in line with the runtime: shown while
 * the plane is visible without live frames, cleared otherwise.
 * @param {Object} runtime Projection runtime.
 */
export function syncProjectionLabel(runtime) {
  if (!runtime) return;
  const wanted = !!(runtime.planeShown && !runtime.liveFrames && runtime.overlayEntry && runtime.cameraId);
  if (wanted) {
    if (S._projectionOverlayOwnerId !== runtime.cameraId) {
      S._cctvOverlayHost.setEntries(
        CCTV_PROJECTION_OVERLAY_SOURCE_ID,
        [runtime.overlayEntry],
        CCTV_PROJECTION_OVERLAY_SOURCE_OPTIONS,
      );
      S._cctvOverlayHost.setVisible(CCTV_PROJECTION_OVERLAY_SOURCE_ID, true);
      S._projectionOverlayOwnerId = runtime.cameraId;
    }
  } else if (S._projectionOverlayOwnerId === runtime.cameraId) {
    clearProjectionOverlay();
  }
}
