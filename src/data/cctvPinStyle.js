// Pure pin artwork of the CCTV group markers: size tier, count text, the SVG
// (lucide "map-pin" body + "cctv" glyph, ISC licence) and a capped LRU cache of
// the rendered data URIs. No Cesium, no DOM.

import {
  CCTV_PIN_ABBREVIATE_FROM,
  CCTV_PIN_BODY_UNITS,
  CCTV_PIN_BOX_UNITS,
  CCTV_PIN_CACHE_MAX,
  CCTV_PIN_CHIP_COLOR,
  CCTV_PIN_COLOR,
  CCTV_PIN_GLYPH_COLOR,
  CCTV_PIN_LARGE_MIN_COUNT,
  CCTV_PIN_MAX_PIXEL_RATIO,
  CCTV_PIN_MEDIUM_MIN_COUNT,
  CCTV_PIN_RING_COLOR,
  CCTV_PIN_WIDTH_PX,
} from './cctvPinConstants.js';

// Path data from lucide-react 'map-pin' (body only) and 'cctv'.
const PIN_BODY_PATH = 'M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0';
const CCTV_GLYPH_PATHS = [
  'M16.75 12h3.632a1 1 0 0 1 .894 1.447l-2.034 4.069a1 1 0 0 1-1.708.134l-2.124-2.97',
  'M17.106 9.053a1 1 0 0 1 .447 1.341l-3.106 6.211a1 1 0 0 1-1.342.447L3.61 12.3a2.92 2.92 0 0 1-1.3-3.91L3.69 5.6a2.92 2.92 0 0 1 3.92-1.3z',
  'M2 19h3.76a2 2 0 0 0 1.8-1.1L9 15',
  'M2 21v-4',
  'M7 9h.01',
];
// The 16 x 20 lucide pin is drawn 1.75x: 28 wide, tip on the bottom centre of the box.
const PIN_SCALE = CCTV_PIN_BODY_UNITS / 16;
const PIN_TRANSLATE_X = (CCTV_PIN_BOX_UNITS - CCTV_PIN_BODY_UNITS) / 2 - 4 * PIN_SCALE;
const PIN_TRANSLATE_Y = CCTV_PIN_BOX_UNITS - 22 * PIN_SCALE;
const CHIP_HEIGHT = 15;
const CHIP_RIGHT_EDGE = CCTV_PIN_BOX_UNITS - 2;
const CHIP_FONT = 'system-ui,-apple-system,Segoe UI,sans-serif';

/**
 * Size tier of a group pin; a merged super-badge is always large.
 * @param {number} count - Cameras in the pin.
 * @param {number} [merged] - Groups folded into it.
 * @returns {'small'|'medium'|'large'}
 */
export function pinTier(count, merged = 0) {
  if (merged > 0 || count >= CCTV_PIN_LARGE_MIN_COUNT) return 'large';
  return count >= CCTV_PIN_MEDIUM_MIN_COUNT ? 'medium' : 'small';
}

/** Count text of the chip: "7", "999", "1.2k", "12k". */
export function formatPinCount(count) {
  const n = Math.floor(Number(count));
  if (!Number.isFinite(n) || n < 0) return '0';
  if (n < CCTV_PIN_ABBREVIATE_FROM) return String(n);
  const tenths = Math.floor(n / 100) / 10;
  return `${tenths >= 10 ? Math.floor(tenths) : tenths}k`;
}

/** Cache key of a rendered pin. */
export function pinCacheKey(tier, count, pixelRatio) {
  return `${tier}|${formatPinCount(count)}|${pixelRatio}`;
}

/** Pixel ratio the artwork is rasterised at: whole numbers in [1, max]. */
export function pinPixelRatio(devicePixelRatio) {
  const ratio = Math.ceil(Number(devicePixelRatio) || 1);
  return Math.min(CCTV_PIN_MAX_PIXEL_RATIO, Math.max(1, ratio));
}

/**
 * Least-recently-used cache; reading an entry makes it the newest.
 * @param {number} max
 */
export function createLru(max) {
  const map = new Map();
  return {
    get(key) {
      if (!map.has(key)) return undefined;
      const value = map.get(key);
      map.delete(key);
      map.set(key, value);
      return value;
    },
    set(key, value) {
      map.delete(key);
      map.set(key, value);
      if (map.size > max) map.delete(map.keys().next().value);
    },
    has: (key) => map.has(key),
    get size() { return map.size; },
  };
}

/**
 * Layout of a tier in CSS px: the square image box and the pin body inside it
 * (tip at the bottom centre of the box).
 */
export function pinMetrics(tier) {
  const unit = CCTV_PIN_WIDTH_PX[tier] / CCTV_PIN_BODY_UNITS;
  return {
    imagePx: CCTV_PIN_BOX_UNITS * unit,
    pinWidthPx: CCTV_PIN_WIDTH_PX[tier],
    pinHeightPx: CCTV_PIN_WIDTH_PX[tier] * 1.25,
    unit,
  };
}

/** SVG markup of a pin with its count chip, in the 48 x 48 unit box. */
export function pinSvg(countText, sizePx) {
  const chipWidth = Math.max(CHIP_HEIGHT, 7 * countText.length + 6);
  const chipX = CHIP_RIGHT_EDGE - chipWidth;
  const glyph = CCTV_GLYPH_PATHS.map((d) => `<path d="${d}"/>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${sizePx}" height="${sizePx}" viewBox="0 0 ${CCTV_PIN_BOX_UNITS} ${CCTV_PIN_BOX_UNITS}">`
    + `<g transform="translate(${PIN_TRANSLATE_X} ${PIN_TRANSLATE_Y}) scale(${PIN_SCALE})">`
    + `<path d="${PIN_BODY_PATH}" fill="${CCTV_PIN_COLOR}" stroke="${CCTV_PIN_RING_COLOR}" stroke-width="0.7" stroke-linejoin="round"/>`
    + `<g transform="translate(12 9.6) scale(0.5) translate(-12 -12)" fill="none" stroke="${CCTV_PIN_GLYPH_COLOR}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${glyph}</g>`
    + '</g>'
    + `<rect x="${chipX}" y="2" width="${chipWidth}" height="${CHIP_HEIGHT}" rx="${CHIP_HEIGHT / 2}" fill="${CCTV_PIN_CHIP_COLOR}" stroke="${CCTV_PIN_RING_COLOR}" stroke-width="1"/>`
    + `<text x="${chipX + chipWidth / 2}" y="12.6" text-anchor="middle" font-family="${CHIP_FONT}" font-size="10" font-weight="700" fill="${CCTV_PIN_GLYPH_COLOR}">${countText}</text>`
    + '</svg>';
}

const cache = createLru(CCTV_PIN_CACHE_MAX);

/**
 * Data URI of the pin for a tier and count, cached by (tier, count text, pixel
 * ratio). The SVG is rasterised at its intrinsic size (CSS px x pixel ratio).
 * @param {'small'|'medium'|'large'} tier
 * @param {number} count
 * @param {number} [devicePixelRatio]
 * @returns {string}
 */
export function pinImage(tier, count, devicePixelRatio = 1) {
  const ratio = pinPixelRatio(devicePixelRatio);
  const key = pinCacheKey(tier, count, ratio);
  const cached = cache.get(key);
  if (cached) return cached;
  const svg = pinSvg(formatPinCount(count), Math.round(pinMetrics(tier).imagePx * ratio));
  const uri = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  cache.set(key, uri);
  return uri;
}

/** Entries in the rendered-pin cache (tests). */
export function pinCacheSize() {
  return cache.size;
}
