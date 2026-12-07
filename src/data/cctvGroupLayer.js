// CCTV group markers: above the badge altitude one map pin per corridor/city
// group (merged in screen space) replaces the camera icons. Rendering lives in
// cctvGroupPins.js; this module owns the index, the mode and the click flight.
// All work runs on camera settle, never per frame.

import * as Cesium from 'cesium';
import { recordAction } from '../log/actionLog.js';
import { CCTV_GROUP_FLIGHT_DURATION_SEC } from './cctvConstants.js';
import { groupFlightTarget, iconCollapsed, nextBadgeMode } from './cctvGroupBadges.js';
import { clearPins, destroyPins, rebuildPins } from './cctvGroupPins.js';
import { buildGroupIndex, unionBBoxes } from './cctvGrouping.js';
import { iconShouldShow } from './cctvPlaneIconOcclusion.js';
import { S } from './cctvState.js';

export { groupBadgeFromPick, handleGroupBadgeHover } from './cctvGroupPins.js';

/** Builds the group index of the loaded catalog (once, at init); pins sit on each group's anchor camera. */
export function buildLayerGroupIndex() {
  S._groupIndex = buildGroupIndex(S._records.map((record) => record.camera));
  S._groupByKey = new Map(S._groupIndex.map((group) => [group.key, group]));
  S._groupPositions = new Map(S._groupIndex.map((group) => [
    group.key, Cesium.Cartesian3.fromDegrees(group.anchor.lon, group.anchor.lat, 0),
  ]));
}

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
 * Re-evaluates badge mode (with hysteresis), the pins and the icon
 * collapse. Runs on camera settle, enable and init, never per frame.
 */
export function refreshGroupBadges() {
  const viewer = S._viewer;
  if (!viewer || viewer.isDestroyed()) return;
  const active = S._enabled && S._groupIndex.length > 0;
  S._badgeMode = active && nextBadgeMode(S._badgeMode, viewer.camera.positionCartographic?.height);
  if (S._badgeMode) rebuildPins();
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
  S._groupIndex = [];
  S._groupByKey = new Map();
  S._groupPositions = new Map();
  S._badgeMode = false;
}

/**
 * Click: fly into the badge's area (union box for a merged badge) and log it.
 * @returns {boolean} True when a flight started.
 */
export function flyToGroupBadge(badge) {
  const viewer = S._viewer;
  if (!viewer || (typeof document !== 'undefined' && document.body?.classList.contains('cockpit-mode')) || viewer.trackedEntity) {
    return false;
  }
  const groups = badge.memberKeys.map((key) => S._groupByKey.get(key)).filter(Boolean);
  if (!groups.length) return false;
  const frustum = viewer.camera.frustum;
  const fov = Number(frustum?.fov) || undefined;
  const aspect = Number(frustum?.aspectRatio) || 1;
  const limitingFov = fov ? Math.min(fov, 2 * Math.atan(Math.tan(fov / 2) * aspect)) : undefined;
  const target = groupFlightTarget(unionBBoxes(groups.map((group) => group.bbox)), limitingFov);
  viewer.camera.flyTo({
    destination: Cesium.Cartesian3.fromDegrees(target.lon, target.lat, target.altitudeM),
    // North-up, straight down: always an upright (non-south-facing) heading.
    orientation: { heading: 0, pitch: -Cesium.Math.PI_OVER_TWO, roll: 0 },
    duration: CCTV_GROUP_FLIGHT_DURATION_SEC,
    easingFunction: Cesium.EasingFunction.CUBIC_IN_OUT,
  });
  const level = badge.merged > 0 ? 'merged' : groups[0].kind;
  recordAction('cctv', 'group_focus', { args: { level, count: badge.count } });
  return true;
}
