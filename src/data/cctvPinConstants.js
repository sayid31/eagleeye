// Constants of the CCTV group pins (cctvPinStyle.js / cctvPinLabels.js / cctvGroupLayer.js).

// Pin body: the hue of the layer's camera accent (#4ecde7 / #6be8ff, 192 deg),
// darkened so the white glyph keeps a 3.6:1 contrast against it.
export const CCTV_PIN_COLOR = '#1590b8';
export const CCTV_PIN_RING_COLOR = '#e8fbff';
export const CCTV_PIN_CHIP_COLOR = '#0b1a26';
export const CCTV_PIN_GLYPH_COLOR = '#ffffff';

// Size tiers by camera count: small < 10, medium 10-49, large >= 50.
export const CCTV_PIN_MEDIUM_MIN_COUNT = 10;
export const CCTV_PIN_LARGE_MIN_COUNT = 50;
// Pin body width in CSS px per tier (the pin is 1.25x as tall).
export const CCTV_PIN_WIDTH_PX = { small: 24, medium: 30, large: 38 };

// Pin artwork is drawn in a 48 x 48 unit box; the pin body is 28 units wide, tip at the bottom centre.
export const CCTV_PIN_BOX_UNITS = 48;
export const CCTV_PIN_BODY_UNITS = 28;

// Counts from this value on are abbreviated ("1.2k").
export const CCTV_PIN_ABBREVIATE_FROM = 1000;
// Rendered pin images kept in the LRU cache.
export const CCTV_PIN_CACHE_MAX = 200;
// Device pixel ratio the artwork is rasterised at (clamped).
export const CCTV_PIN_MAX_PIXEL_RATIO = 3;

// Billboard distance scaling: full size at the badge altitude, 70% at country scale.
export const CCTV_PIN_SCALE_NEAR_M = 4_000;
export const CCTV_PIN_SCALE_FAR_M = 6_000_000;
export const CCTV_PIN_SCALE_FAR_FACTOR = 0.7;
export const CCTV_PIN_HOVER_SCALE = 1.15;

// Group-name labels beside the pins: only the largest few, only when clear of every pin and label.
export const CCTV_PIN_NAME_LABEL_MAX = 6;
export const CCTV_PIN_NAME_FONT_PX = 12;
export const CCTV_PIN_NAME_CHAR_PX = 7;
export const CCTV_PIN_NAME_HEIGHT_PX = 20;
export const CCTV_PIN_NAME_GAP_PX = 4;
// A name label / tooltip starts this far right of the pin's image box (clear of the gap, so a label never collides with its own pin).
export const CCTV_PIN_NAME_OFFSET_PX = 6;
