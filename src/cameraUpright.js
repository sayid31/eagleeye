/**
 * Upright heading — the one rule every SYSTEM-chosen camera pose passes through.
 *
 * The default basemap (`bing-labels`) and every other raster stack burn their
 * labels into north-up tiles. A camera facing south (heading ~180°) therefore
 * shows every street and city name upside-down, and the land reads mirrored
 * (Madura under Surabaya instead of above it). Owner requirement 2026-11-27: no
 * "north up" button — a flight the app chooses must simply never land that way.
 *
 * Readable range: |heading| <= 90° (north-east through north to north-west,
 * edges inclusive). At exactly ±90° labels read sideways, which is still
 * legible; past it they are closer to upside-down than to upright. A heading
 * outside the range is turned by 180°: the camera looks along the same line
 * from the opposite side, so a curated framing that looks down a street or
 * along a bridge keeps that axis and its target, only the side it is seen
 * from changes. Rationale and rejected options: docs/DECISIONS.md 2026-11-27.
 *
 * Applies to poses the app chooses (fly-to, search, presets, focus transfer,
 * in-place tilt). It is NOT applied to user motion (drag/rotate), explicit
 * voice rotate/orbit, cockpit or tracking-follow, which look where a person
 * points on purpose. The CCTV flight is covered since 2026-12-17: 2D flies
 * north-up, 3D passes the device heading through this rule (the video plane and
 * coverage footprint still use the true heading). See docs/DECISIONS.md.
 *
 * Pure: no Cesium import, so it is testable in Node without a viewer.
 */

/** Largest |heading| in degrees whose north-up labels still read (sideways at the edge). */
export const READABLE_HEADING_LIMIT_DEG = 90;

/** Wrap degrees into (-180, 180]. */
function signedDeg(deg) {
  const wrapped = ((deg % 360) + 360) % 360;
  return wrapped > 180 ? wrapped - 360 : wrapped;
}

/**
 * Whether a heading keeps north-up map labels readable.
 * @param {number} headingDeg - Heading in degrees, any range (0 = north, 90 = east).
 * @returns {boolean} False for a non-finite heading.
 */
export function isReadableHeadingDeg(headingDeg) {
  if (!Number.isFinite(headingDeg)) return false;
  return Math.abs(signedDeg(headingDeg)) <= READABLE_HEADING_LIMIT_DEG;
}

/**
 * Map a heading into the readable range, turning an unreadable one by 180°.
 * @param {number} headingDeg - Heading in degrees, any range.
 * @returns {number} Degrees in [-90, 90]; 0 (north) for a non-finite input.
 */
export function uprightHeadingDeg(headingDeg) {
  if (!Number.isFinite(headingDeg)) return 0;
  const signed = signedDeg(headingDeg);
  if (Math.abs(signed) <= READABLE_HEADING_LIMIT_DEG) return signed;
  return signedDeg(signed + 180);
}

/**
 * Radian twin of `uprightHeadingDeg`, for Cesium `camera.heading` / HeadingPitchRange.
 * @param {number} headingRad - Heading in radians, any range.
 * @returns {number} Radians in [-PI/2, PI/2]; 0 for a non-finite input.
 */
export function uprightHeading(headingRad) {
  if (!Number.isFinite(headingRad)) return 0;
  return uprightHeadingDeg(headingRad * 180 / Math.PI) * Math.PI / 180;
}
