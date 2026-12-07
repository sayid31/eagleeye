// Cesium rendering of the CCTV group pins: a BillboardCollection of map pins
// (pickable by id `cctv-group:<key>`), a LabelCollection for the hover tooltip
// and the few allowed name labels. All work runs on camera settle and on
// pointer moves, never per frame.

import * as Cesium from 'cesium';
import { CCTV_GROUP_HOVER_NAMES, CCTV_GROUP_ID_PREFIX } from './cctvConstants.js';
import { mergeBadges } from './cctvGroupBadges.js';
import { CCTV_PIN_HOVER_SCALE, CCTV_PIN_NAME_FONT_PX, CCTV_PIN_NAME_GAP_PX, CCTV_PIN_NAME_OFFSET_PX, CCTV_PIN_SCALE_FAR_FACTOR, CCTV_PIN_SCALE_FAR_M, CCTV_PIN_SCALE_NEAR_M } from './cctvPinConstants.js';
import { pinNameText, selectNameLabels } from './cctvPinLabels.js';
import { pinImage, pinMetrics, pinTier } from './cctvPinStyle.js';
import { horizonOccluder } from './iconOrientation.js';
import { S } from './cctvState.js';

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

function visibleGroupPoints(scene, viewport) {
  const occluder = horizonOccluder(scene.camera);
  const points = [];
  for (const group of S._groupIndex) {
    const position = S._groupPositions.get(group.key);
    if (!occluder.isPointVisible(position)) continue;
    const screen = scene.cartesianToCanvasCoordinates(position);
    if (!screen || screen.x < 0 || screen.x > viewport.width || screen.y < 0 || screen.y > viewport.height) continue;
    points.push({ key: group.key, label: group.label, count: group.count, x: screen.x, y: screen.y });
  }
  return points;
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

/** Rebuilds the pins of the visible groups (merged in screen space) and their name labels. */
export function rebuildPins() {
  ensureCollections();
  clearPins();
  const scene = S._viewer.scene;
  const viewport = {
    width: scene.canvas.clientWidth || scene.canvas.width || 0,
    height: scene.canvas.clientHeight || scene.canvas.height || 0,
  };
  const pixelRatio = globalThis.devicePixelRatio;
  const screenByKey = new Map(visibleGroupPoints(scene, viewport).map((point) => [point.key, point]));
  for (const merged of mergeBadges([...screenByKey.values()])) {
    const id = `${CCTV_GROUP_ID_PREFIX}${merged.key}`;
    const tier = pinTier(merged.count, merged.merged);
    const { imagePx } = pinMetrics(tier);
    const { x, y } = screenByKey.get(merged.key);
    const primitive = S._groupBillboards.add({
      id,
      position: S._groupPositions.get(merged.key),
      image: pinImage(tier, merged.count, pixelRatio),
      width: imagePx,
      height: imagePx,
      verticalOrigin: Cesium.VerticalOrigin.BOTTOM,
      horizontalOrigin: Cesium.HorizontalOrigin.CENTER,
      scaleByDistance: PIN_SCALE_BY_DISTANCE,
      disableDepthTestDistance: Number.POSITIVE_INFINITY,
    });
    S._groupBadges.set(id, { ...merged, tier, x, y, primitive, nameLabel: null });
  }
  for (const badge of selectNameLabels([...S._groupBadges.values()], viewport)) {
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
  const names = S._groupByKey.get(badge.key)?.names.slice(0, CCTV_GROUP_HOVER_NAMES) ?? [];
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
