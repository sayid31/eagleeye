// Cesium rendering of the CCTV group pins: a BillboardCollection of map pins
// (pickable by id `cctv-group:<key>`), a LabelCollection for the hover tooltip
// and the few allowed name labels. All work runs on camera settle and on
// pointer moves, never per frame.

import * as Cesium from 'cesium';
import { CCTV_CLUSTER_RADIUS_PX, CCTV_CLUSTER_VIEW_MARGIN_PX, CCTV_GROUP_HOVER_NAMES, CCTV_GROUP_ID_PREFIX } from './cctvConstants.js';
import { clusterScreenPoints } from './cctvClusters.js';
import { CCTV_PIN_HOVER_SCALE, CCTV_PIN_NAME_FONT_PX, CCTV_PIN_NAME_GAP_PX, CCTV_PIN_NAME_OFFSET_PX, CCTV_PIN_SCALE_FAR_FACTOR, CCTV_PIN_SCALE_FAR_M, CCTV_PIN_SCALE_NEAR_M } from './cctvPinConstants.js';
import { clusterPinCaption, clusterPinLabel, pinNameText, selectNameLabels } from './cctvPinLabels.js';
import { withoutLiveScreenRecord } from './cctvScreenLabel.js';
import { calloutRecords, clusteredCameraIds, nearAnyPin } from './cctvGroupBadges.js';
import { pinImage, pinMetrics, pinTier } from './cctvPinStyle.js';
import { horizonOccluder } from './iconOrientation.js';
import { S } from './cctvState.js';

// Reused per projection: one camera at a time, read before the next call.
const SCRATCH_SCREEN = new Cesium.Cartesian2();
const LABEL_FONT = `600 ${CCTV_PIN_NAME_FONT_PX}px system-ui, sans-serif`;
const LABEL_BACKGROUND = Cesium.Color.fromCssColorString('#0b1a26').withAlpha(0.86);
const LABEL_TEXT = Cesium.Color.fromCssColorString('#cfeffa');
const LABEL_PADDING = new Cesium.Cartesian2(CCTV_PIN_NAME_GAP_PX, 3);
const PIN_SCALE_BY_DISTANCE = new Cesium.NearFarScalar(CCTV_PIN_SCALE_NEAR_M, 1, CCTV_PIN_SCALE_FAR_M, CCTV_PIN_SCALE_FAR_FACTOR);

function ensureCollections() {
  const primitives = S._viewer?.scene.primitives;
  if (!primitives) return;
  if (!S._groupBillboards) {
    S._groupBillboards = new Cesium.BillboardCollection();
    primitives.add(S._groupBillboards);
  }
  if (!S._groupLabels) {
    S._groupLabels = new Cesium.LabelCollection();
    primitives.add(S._groupLabels);
  }
}

function setCursor(value) {
  const style = S._viewer?.scene?.canvas?.style;
  if (style) style.cursor = value;
}

/** Empties both collections and forgets the badges. */
export function clearPins() {
  S._groupBillboards?.removeAll();
  S._groupLabels?.removeAll();
  S._groupBadges = new Map();
  S._clusteredIds = new Set();
  S._groupTooltip = null;
  S._hoveredBadgeId = null;
  setCursor('');
}

/** Removes both collections from the scene. */
export function destroyPins(viewer) {
  if (viewer && !viewer.isDestroyed()) {
    if (S._groupBillboards) viewer.scene.primitives.remove(S._groupBillboards);
    if (S._groupLabels) viewer.scene.primitives.remove(S._groupLabels);
  }
  S._groupBillboards = null;
  S._groupLabels = null;
  S._groupBadges = new Map();
  S._groupTooltip = null;
}

/**
 * Screen positions of the cameras in view (or within the cluster margin of it)
 * and not behind the horizon. `inside` marks those within the viewport itself.
 * @returns {Array<{id: string, x: number, y: number, inside: boolean, camera: object}>}
 */
export function projectCameras(scene, viewport) {
  const occluder = horizonOccluder(scene.camera);
  const margin = CCTV_CLUSTER_VIEW_MARGIN_PX;
  const points = [];
  for (const record of S._records) {
    const position = record.billboard?.position;
    if (!position || !occluder.isPointVisible(position)) continue;
    const screen = scene.cartesianToCanvasCoordinates(position, SCRATCH_SCREEN);
    if (!screen || screen.x < -margin || screen.x > viewport.width + margin || screen.y < -margin || screen.y > viewport.height + margin) continue;
    const inside = screen.x >= 0 && screen.x <= viewport.width && screen.y >= 0 && screen.y <= viewport.height;
    points.push({ id: record.camera.id, x: screen.x, y: screen.y, inside, camera: record.camera });
  }
  return points;
}

/** Canvas size in CSS px. */
export function sceneViewport(scene) {
  return {
    width: scene.canvas.clientWidth || scene.canvas.width || 0,
    height: scene.canvas.clientHeight || scene.canvas.height || 0,
  };
}

/** Pixel offset of a label/tooltip: right of the pin's image box, at mid pin height. */
function sideOffset(tier) {
  const { imagePx, pinHeightPx } = pinMetrics(tier);
  return new Cesium.Cartesian2(imagePx / 2 + CCTV_PIN_NAME_OFFSET_PX, -pinHeightPx / 2);
}

function addNameLabel(badge) {
  return S._groupLabels.add({
    id: badge.primitive.id,
    position: badge.primitive.position,
    text: pinNameText(badge),
    font: LABEL_FONT,
    fillColor: LABEL_TEXT,
    showBackground: true,
    backgroundColor: LABEL_BACKGROUND,
    backgroundPadding: LABEL_PADDING,
    horizontalOrigin: Cesium.HorizontalOrigin.LEFT,
    verticalOrigin: Cesium.VerticalOrigin.CENTER,
    pixelOffset: sideOffset(badge.tier),
    disableDepthTestDistance: Number.POSITIVE_INFINITY,
  });
}

/**
 * Rebuilds the cluster pins (leader camera = pin tip) and their name labels.
 * @param {ReturnType<typeof projectCameras>} points
 */
export function rebuildPins(points) {
  ensureCollections();
  clearPins();
  const viewport = sceneViewport(S._viewer.scene);
  const pixelRatio = globalThis.devicePixelRatio;
  const leaders = new Set();
  for (const cluster of clusterScreenPoints(points, CCTV_CLUSTER_RADIUS_PX, S._clusterLeaders)) {
    const { id: leaderId, x, y, camera } = points[cluster.leader];
    const id = `${CCTV_GROUP_ID_PREFIX}cluster:${leaderId}`;
    const count = cluster.members.length;
    const tier = pinTier(count);
    const { imagePx } = pinMetrics(tier);
    leaders.add(leaderId);
    const primitive = S._groupBillboards.add({
      id,
      position: Cesium.Cartesian3.fromDegrees(camera.lon, camera.lat, 0),
      image: pinImage(tier, count, pixelRatio),
      width: imagePx,
      height: imagePx,
      verticalOrigin: Cesium.VerticalOrigin.BOTTOM,
      horizontalOrigin: Cesium.HorizontalOrigin.CENTER,
      scaleByDistance: PIN_SCALE_BY_DISTANCE,
      disableDepthTestDistance: Number.POSITIVE_INFINITY,
    });
    const cameras = cluster.members.map((index) => points[index].camera);
    // A pin standing for several cameras shows only its count; a single camera keeps its name.
    const label = clusterPinLabel(count, camera);
    S._groupBadges.set(id, {
      key: `cluster:${leaderId}`, label, count, merged: 0, caption: clusterPinCaption(count),
      cameras, tier, x, y, primitive, nameLabel: null,
    });
  }
  S._clusterLeaders = leaders;
  S._clusteredIds = clusteredCameraIds(S._groupBadges.values());
  for (const badge of selectNameLabels([...S._groupBadges.values()].filter((badge) => badge.label), viewport)) {
    badge.nameLabel = addNameLabel(badge);
  }
  S._groupTooltip = S._groupLabels.add({
    text: '',
    show: false,
    font: LABEL_FONT,
    fillColor: LABEL_TEXT,
    showBackground: true,
    backgroundColor: LABEL_BACKGROUND,
    backgroundPadding: LABEL_PADDING,
    horizontalOrigin: Cesium.HorizontalOrigin.LEFT,
    verticalOrigin: Cesium.VerticalOrigin.CENTER,
    disableDepthTestDistance: Number.POSITIVE_INFINITY,
  });
}

/** The badge a scene pick landed on, or null. */
export function groupBadgeFromPick(picked) {
  const id = picked?.id ?? picked?.primitive?.id;
  return typeof id === 'string' && id.startsWith(CCTV_GROUP_ID_PREFIX) ? (S._groupBadges.get(id) || null) : null;
}

function hoverText(badge) {
  const names = badge.cameras.slice(0, CCTV_GROUP_HOVER_NAMES).map((camera) => String(camera.name ?? '').trim() || camera.id);
  return [badge.caption, ...names].join('\n');
}

function setHovered(badge, hovered) {
  badge.primitive.scale = hovered ? CCTV_PIN_HOVER_SCALE : 1;
  if (badge.nameLabel) badge.nameLabel.show = !hovered;
}

/** Hover: the pin under the pointer grows and lists its caption and first camera names beside it. */
export function handleGroupBadgeHover(position) {
  if (!S._badgeMode || S._cameraMoving || !position) return;
  const badge = groupBadgeFromPick(S._viewer.scene.pick(position));
  const id = badge ? `${CCTV_GROUP_ID_PREFIX}${badge.key}` : null;
  if (id === S._hoveredBadgeId) return;
  const previous = S._groupBadges.get(S._hoveredBadgeId);
  if (previous) setHovered(previous, false);
  const tooltip = S._groupTooltip;
  if (badge) {
    setHovered(badge, true);
    if (tooltip) {
      tooltip.id = id;
      tooltip.text = hoverText(badge);
      tooltip.position = badge.primitive.position;
      tooltip.pixelOffset = sideOffset(badge.tier);
      tooltip.show = true;
    }
  } else if (tooltip) {
    tooltip.show = false;
  }
  setCursor(badge ? 'pointer' : '');
  S._hoveredBadgeId = id;
  S._viewer.scene.requestRender?.();
}

/**
 * Records that may carry a detection callout, never one standing over a count
 * pin currently drawn (checked against the pins' live screen positions, not
 * the mode flag, so it also holds mid-flight and in the hysteresis band).
 * The selected camera is also dropped while its video screen shows live frames.
 * @param {object|null} activeRecord - Record of the selected camera.
 * @returns {Array<object>}
 */
export function detectionCalloutRecords(activeRecord) {
  const scene = S._viewer?.scene;
  const countPins = [];
  if (scene) {
    for (const badge of S._groupBadges.values()) {
      const screen = badge.count > 1 && scene.cartesianToCanvasCoordinates(badge.primitive.position);
      if (screen) countPins.push({ x: screen.x, y: screen.y });
    }
  }
  const underPin = (record) => {
    if (!countPins.length || !record.position) return false;
    const screen = scene.cartesianToCanvasCoordinates(record.position);
    return Boolean(screen) && nearAnyPin(screen, countPins, CCTV_CLUSTER_RADIUS_PX);
  };
  const records = calloutRecords(S._records, {
    badgeMode: S._badgeMode,
    activeRecord,
    clusteredIds: S._clusteredIds,
    underPin,
  });
  return withoutLiveScreenRecord(records, activeRecord);
}
