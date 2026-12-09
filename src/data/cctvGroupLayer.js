// CCTV cluster pins: unless few cameras are in view or the camera is low, numbered
// proximity-cluster pins replace the camera icons. Rendering lives in
// cctvGroupPins.js, the pure rules in cctvClusters.js; this module owns the mode
// and the click flight.
// All work runs on camera settle, never per frame.

import * as Cesium from 'cesium';
import { recordAction } from '../log/actionLog.js';
import { CCTV_GROUP_FLIGHT_DURATION_SEC } from './cctvConstants.js';
import { clusterFlightTarget, nextIndividualMode } from './cctvClusters.js';
import { iconCollapsed } from './cctvGroupBadges.js';
import { clearPins, destroyPins, projectCameras, rebuildPins, sceneViewport } from './cctvGroupPins.js';
import { iconShouldShow } from './cctvPlaneIconOcclusion.js';
import { S } from './cctvState.js';

export { groupBadgeFromPick, handleGroupBadgeHover } from './cctvGroupPins.js';

/** Shows/hides camera icons for the current badge mode; the active camera is always drawn. */
export function applyIconCollapse() {
  for (const record of S._records) {
    const collapsed = iconCollapsed(S._badgeMode, record.camera.id, [S._activeCameraId]);
    if (Boolean(record.groupCollapsed) === collapsed) continue;
    record.groupCollapsed = collapsed;
    if (record.billboard) record.billboard.show = iconShouldShow(record);
  }
}

/**
 * Re-evaluates pin mode (with hysteresis), the pins and the icon collapse.
 * Runs on camera settle, enable and init, never per frame.
 */
export function refreshGroupBadges() {
  const viewer = S._viewer;
  if (!viewer || viewer.isDestroyed()) return;
  const active = S._enabled && S._records.length > 0;
  let points = [];
  if (active) {
    points = projectCameras(viewer.scene, sceneViewport(viewer.scene));
    const inView = points.reduce((sum, point) => sum + (point.inside ? 1 : 0), 0);
    S._badgeMode = !nextIndividualMode(!S._badgeMode, viewer.camera.positionCartographic?.height, inView);
  } else {
    S._badgeMode = false;
  }
  if (S._badgeMode) rebuildPins(points);
  else clearPins();
  applyIconCollapse();
  viewer.scene.requestRender?.();
}

/** Switches badges off (layer disabled). */
export function hideGroupBadges() {
  S._badgeMode = false;
  clearPins();
  applyIconCollapse();
}

/** Removes the pin collections from the scene (layer destroyed). */
export function destroyGroupBadges(viewer) {
  destroyPins(viewer);
  S._clusterLeaders = new Set();
  S._badgeMode = false;
}

/**
 * Click: fly to the pose where the cluster splits into sub-clusters (icons at
 * the last level) and log it.
 * @returns {boolean} True when a flight started.
 */
export function flyToGroupBadge(badge) {
  const viewer = S._viewer;
  if (!viewer || (typeof document !== 'undefined' && document.body?.classList.contains('cockpit-mode')) || viewer.trackedEntity) {
    return false;
  }
  if (!badge.cameras.length) return false;
  const frustum = viewer.camera.frustum;
  const fov = Number(frustum?.fov) || undefined;
  const aspect = Number(frustum?.aspectRatio) || 1;
  const limitingFov = fov ? Math.min(fov, 2 * Math.atan(Math.tan(fov / 2) * aspect)) : undefined;
  const { width, height } = sceneViewport(viewer.scene);
  const target = clusterFlightTarget(badge.cameras, {
    currentAltitudeM: viewer.camera.positionCartographic?.height,
    fovRad: limitingFov,
    viewportPx: Math.min(width, height) || undefined,
  });
  viewer.camera.flyTo({
    destination: Cesium.Cartesian3.fromDegrees(target.lon, target.lat, target.altitudeM),
    // North-up, straight down: always an upright (non-south-facing) heading.
    orientation: { heading: 0, pitch: -Cesium.Math.PI_OVER_TWO, roll: 0 },
    duration: CCTV_GROUP_FLIGHT_DURATION_SEC,
    easingFunction: Cesium.EasingFunction.CUBIC_IN_OUT,
  });
  recordAction('cctv', 'group_focus', { args: { level: target.final ? 'final' : 'cluster', count: badge.count } });
  return true;
}
