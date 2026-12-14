// Which CCTV group pins get a name label beside them: the largest few, and
// only when the label clears every pin and every label kept before it. Pure.

import { CCTV_PIN_NAME_CHAR_PX, CCTV_PIN_NAME_GAP_PX, CCTV_PIN_NAME_HEIGHT_PX, CCTV_PIN_NAME_LABEL_MAX, CCTV_PIN_NAME_OFFSET_PX } from './cctvPinConstants.js';
import { pinMetrics } from './cctvPinStyle.js';
import { placeLabelsWithoutOverlap } from './detectionLabelCollision.js';

/**
 * Map name label of a cluster pin: the camera's name for a single camera, none ('') for a cluster,
 * which shows only its count badge.
 */
export function clusterPinLabel(count, camera) {
  return count === 1 ? String(camera?.name ?? '').trim() : '';
}

/** Hover caption of a cluster pin: its camera count. */
export function clusterPinCaption(count) {
  return count === 1 ? '1 camera' : `${count} cameras`;
}

/** Name text of a badge: the group label, "+N" when groups merged into it. */
export function pinNameText(badge) {
  return badge.merged > 0 ? `${badge.label} +${badge.merged}` : badge.label;
}

/** Screen rectangle of a pin's image box; its tip sits on (x, y). */
export function pinRect(badge) {
  const { imagePx } = pinMetrics(badge.tier);
  return { x: badge.x - imagePx / 2, y: badge.y - imagePx, w: imagePx, h: imagePx };
}

/** Screen rectangle of a badge's name label, to the right of its pin. */
export function nameRect(badge) {
  const { imagePx, pinHeightPx } = pinMetrics(badge.tier);
  const width = pinNameText(badge).length * CCTV_PIN_NAME_CHAR_PX + 2 * CCTV_PIN_NAME_GAP_PX;
  return {
    x: badge.x + imagePx / 2 + CCTV_PIN_NAME_OFFSET_PX,
    y: badge.y - pinHeightPx / 2 - CCTV_PIN_NAME_HEIGHT_PX / 2,
    w: width,
    h: CCTV_PIN_NAME_HEIGHT_PX,
  };
}

/**
 * Badges that get a name label: at most `max`, largest first, each only when
 * its label fits inside the viewport and clears all pins and the kept labels.
 * @param {Array<{key: string, label: string, merged: number, count: number, tier: string, x: number, y: number}>} badges
 * @param {{width: number, height: number}} viewport
 * @param {number} [max]
 * @returns {Array<object>} The labelled badges, in priority order.
 */
export function selectNameLabels(badges, viewport, max = CCTV_PIN_NAME_LABEL_MAX) {
  const ranked = [...badges]
    .sort((a, b) => b.count - a.count || a.key.localeCompare(b.key))
    .slice(0, max);
  return placeLabelsWithoutOverlap(ranked, {
    rectFor: nameRect,
    idFor: (badge) => badge.key,
    gapPx: CCTV_PIN_NAME_GAP_PX,
    viewport,
    reserved: badges.map(pinRect),
  }).placed;
}
