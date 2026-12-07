// CCTV group badges: above the badge altitude one pill-shaped label per
// corridor/city group replaces the camera icons. Badges are a Cesium
// LabelCollection (same scene-primitive family as the icon BillboardCollection,
// pickable by id, no DOM). All work runs on camera settle, never per frame.

import * as Cesium from 'cesium';
import { recordAction } from '../log/actionLog.js';
import { CCTV_GROUP_FLIGHT_DURATION_SEC, CCTV_GROUP_HOVER_NAMES, CCTV_GROUP_ID_PREFIX } from './cctvConstants.js';
import { groupFlightTarget, iconCollapsed, mergeBadges, nextBadgeMode } from './cctvGroupBadges.js';
import { buildGroupIndex, unionBBoxes } from './cctvGrouping.js';
import { iconShouldShow } from './cctvPlaneIconOcclusion.js';
import { horizonOccluder } from './iconOrientation.js';
import { S } from './cctvState.js';

const BADGE_FONT = '600 13px system-ui, sans-serif';
const BADGE_BACKGROUND = Cesium.Color.fromCssColorString('#0b1a26').withAlpha(0.86);
const BADGE_TEXT = Cesium.Color.fromCssColorString('#cfeffa');
const BADGE_PADDING = new Cesium.Cartesian2(9, 6);

/** Builds the group index of the loaded catalog (once, at init). */
export function buildLayerGroupIndex() {
  S._groupIndex = buildGroupIndex(S._records.map((record) => record.camera));
  S._groupByKey = new Map(S._groupIndex.map((group) => [group.key, group]));
  S._groupPositions = new Map(S._groupIndex.map((group) => [
    group.key, Cesium.Cartesian3.fromDegrees(group.centroid.lon, group.centroid.lat, 0),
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

function ensureLabels() {
  if (S._groupLabels || !S._viewer) return;
  S._groupLabels = new Cesium.LabelCollection();
  S._viewer.scene.primitives.add(S._groupLabels);
}

function visibleGroupPoints(scene) {
  const occluder = horizonOccluder(scene.camera);
  const width = scene.canvas.clientWidth || scene.canvas.width || 0;
  const height = scene.canvas.clientHeight || scene.canvas.height || 0;
  const points = [];
  for (const group of S._groupIndex) {
    const position = S._groupPositions.get(group.key);
    if (!occluder.isPointVisible(position)) continue;
    const screen = scene.cartesianToCanvasCoordinates(position);
    if (!screen || screen.x < 0 || screen.x > width || screen.y < 0 || screen.y > height) continue;
    points.push({ key: group.key, label: group.label, count: group.count, x: screen.x, y: screen.y });
  }
  return points;
}

function rebuildBadges() {
  ensureLabels();
  S._groupLabels.removeAll();
  S._groupBadges = new Map();
  S._hoveredBadgeId = null;
  for (const badge of mergeBadges(visibleGroupPoints(S._viewer.scene))) {
    const id = `${CCTV_GROUP_ID_PREFIX}${badge.key}`;
    S._groupBadges.set(id, { ...badge, primitive: S._groupLabels.add({
      id,
      position: S._groupPositions.get(badge.key),
      text: badge.caption,
      font: BADGE_FONT,
      fillColor: BADGE_TEXT,
      showBackground: true,
      backgroundColor: BADGE_BACKGROUND,
      backgroundPadding: BADGE_PADDING,
      horizontalOrigin: Cesium.HorizontalOrigin.CENTER,
      verticalOrigin: Cesium.VerticalOrigin.CENTER,
      disableDepthTestDistance: Number.POSITIVE_INFINITY,
    }) });
  }
}

/**
 * Re-evaluates badge mode (with hysteresis), the badges and the icon
 * collapse. Runs on camera settle, enable and init, never per frame.
 */
export function refreshGroupBadges() {
  const viewer = S._viewer;
  if (!viewer || viewer.isDestroyed()) return;
  const active = S._enabled && S._groupIndex.length > 0;
  S._badgeMode = active && nextBadgeMode(S._badgeMode, viewer.camera.positionCartographic?.height);
  if (S._badgeMode) rebuildBadges();
  else if (S._groupLabels) { S._groupLabels.removeAll(); S._groupBadges = new Map(); }
  applyIconCollapse();
  viewer.scene.requestRender?.();
}

/** Switches badges off (layer disabled). */
export function hideGroupBadges() {
  S._badgeMode = false;
  S._groupLabels?.removeAll();
  S._groupBadges = new Map();
  applyIconCollapse();
}

/** Removes the badge collection from the scene (layer destroyed). */
export function destroyGroupBadges(viewer) {
  if (S._groupLabels && viewer && !viewer.isDestroyed()) viewer.scene.primitives.remove(S._groupLabels);
  S._groupLabels = null;
  S._groupBadges = new Map();
  S._groupIndex = [];
  S._groupByKey = new Map();
  S._groupPositions = new Map();
  S._badgeMode = false;
}

/** The badge a scene pick landed on, or null. */
export function groupBadgeFromPick(picked) {
  const id = picked?.id ?? picked?.primitive?.id;
  return typeof id === 'string' && id.startsWith(CCTV_GROUP_ID_PREFIX) ? (S._groupBadges.get(id) || null) : null;
}

function hoverText(badge) {
  const names = S._groupByKey.get(badge.key)?.names.slice(0, CCTV_GROUP_HOVER_NAMES) ?? [];
  return [badge.caption, ...names].join('\n');
}

/** Hover: the badge under the pointer lists its first camera names; others show the caption. */
export function handleGroupBadgeHover(position) {
  if (!S._badgeMode || S._cameraMoving || !position) return;
  const badge = groupBadgeFromPick(S._viewer.scene.pick(position));
  const id = badge ? `${CCTV_GROUP_ID_PREFIX}${badge.key}` : null;
  if (id === S._hoveredBadgeId) return;
  const previous = S._groupBadges.get(S._hoveredBadgeId);
  if (previous) previous.primitive.text = previous.caption;
  if (badge) badge.primitive.text = hoverText(badge);
  S._hoveredBadgeId = id;
  S._viewer.scene.requestRender?.();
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
