import * as Cesium from 'cesium';
import { uprightHeading } from '../cameraUpright.js';

/** Camera pitch of the cable/landing flight, degrees (looking down and ahead). */
export const CABLE_FLIGHT_PITCH_DEG = -52;
/** Camera altitude above the target, metres. */
export const CABLE_FLIGHT_ALTITUDE_M = 6500;
/** Flight duration, seconds. */
export const CABLE_FLIGHT_DURATION_S = 1.35;

/**
 * Distance from the camera to the look-at target along the view direction.
 * The camera sits `ALTITUDE` above the target, so altitude = range * sin(|pitch|)
 * and therefore range = ALTITUDE / sin(|pitch|) (about 8,248 m at -52 deg).
 * @returns {number} Metres.
 */
export function cableFlightRangeM() {
  return CABLE_FLIGHT_ALTITUDE_M / Math.sin(Math.abs(CABLE_FLIGHT_PITCH_DEG) * Math.PI / 180);
}

/**
 * Pick the lon/lat the camera must centre on after a click.
 * A cable (a line) centres the clicked ground point, because the record's
 * reference is a summary of the whole line, not where the person clicked. A
 * landing point, or a reference stem (it stands on its own reference point),
 * centres the reference itself. A failed pick falls back to the reference.
 * @param {{ kind?: string, clickTarget?: string, reference?: {lon:number,lat:number} }} record
 * @param {{ lon: number, lat: number } | null} groundPick - Ground point under the click, if any.
 * @returns {{ lon: number, lat: number } | null}
 */
export function resolveCableFlightTarget(record, groundPick) {
  const reference = record?.reference;
  const isLine = record?.kind === 'cable' && record?.clickTarget !== 'reference';
  if (isLine && Number.isFinite(groundPick?.lon) && Number.isFinite(groundPick?.lat)) {
    return { lon: groundPick.lon, lat: groundPick.lat };
  }
  if (Number.isFinite(reference?.lon) && Number.isFinite(reference?.lat)) {
    return { lon: reference.lon, lat: reference.lat };
  }
  return null;
}

/**
 * Ground lon/lat (degrees) under a screen position, or null when the ray misses
 * the ellipsoid (for example a click on the horizon).
 * @param {object} viewer - Cesium viewer.
 * @param {{ x: number, y: number }} position - Window position of the click.
 * @returns {{ lon: number, lat: number } | null}
 */
export function pickGroundLonLat(viewer, position) {
  const ellipsoid = viewer?.scene?.globe?.ellipsoid ?? Cesium.Ellipsoid.WGS84;
  const cartesian = viewer?.camera?.pickEllipsoid?.(position, ellipsoid);
  if (!cartesian) return null;
  const carto = Cesium.Cartographic.fromCartesian(cartesian, ellipsoid);
  if (!carto) return null;
  return { lon: Cesium.Math.toDegrees(carto.longitude), lat: Cesium.Math.toDegrees(carto.latitude) };
}

/**
 * Fly so that `target` sits at the screen centre: a zero-radius bounding sphere
 * on the ground with the camera offset back along the view direction.
 * @param {object} viewer - Cesium viewer.
 * @param {{ lon: number, lat: number }} target
 */
export function flyToCableTarget(viewer, target) {
  if (!viewer || !target) return;
  const center = Cesium.Cartesian3.fromDegrees(target.lon, target.lat, 0);
  viewer.camera.cancelFlight();
  viewer.camera.flyToBoundingSphere(new Cesium.BoundingSphere(center, 0), {
    offset: new Cesium.HeadingPitchRange(
      uprightHeading(viewer.camera.heading),
      Cesium.Math.toRadians(CABLE_FLIGHT_PITCH_DEG),
      cableFlightRangeM(),
    ),
    duration: CABLE_FLIGHT_DURATION_S,
    easingFunction: Cesium.EasingFunction.CUBIC_IN_OUT,
  });
}

/**
 * Mean lon/lat of points, safe across the antimeridian: longitude is averaged as
 * unit vectors, so 179 and -179 give 180, not 0.
 * @param {Array<[number, number]>} points - [lon, lat] degrees.
 * @returns {{ lon: number, lat: number } | null} Null for no points.
 */
export function meanLonLat(points) {
  if (!points?.length) return null;
  let x = 0;
  let y = 0;
  let latSum = 0;
  for (const [lon, lat] of points) {
    const rad = lon * Math.PI / 180;
    x += Math.cos(rad);
    y += Math.sin(rad);
    latSum += lat;
  }
  const lat = latSum / points.length;
  if (Math.hypot(x, y) < 1e-9) return { lon: points[0][0], lat };
  return { lon: Math.atan2(y, x) * 180 / Math.PI, lat };
}
