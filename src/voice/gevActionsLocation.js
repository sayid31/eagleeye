// Moved out of gevActions.js (gevActionsLocation).

import { CITY_POIS, findPoiByName, flyToLandmark, flyToPOI, flyToPresetLocation, searchAndFlyTo } from '../locations.js';
import { clampNumber, normalizeLocationId } from './gevActionsNormalize.js';
import {
  coordinateQueryOutcome,
  geocodeAgreesWithCoordinates,
  resolveLocationIntent,
  shouldGeocodeCoordinateQuery,
} from './gevLocationIntent.js';

const DEFAULT_FLY = { flyToLandmark, flyToPOI, flyToPresetLocation, searchAndFlyTo };
const CANCELLED = Object.freeze({ cancelled: true });

/**
 * The camera range a voice request may set, or null for automatic framing.
 *
 * The model fills `rangeM` on almost every call (strict-normalized schemas make
 * it required; logs showed a filler 1000 m even with viewMode "overview"), so a
 * value is honored only when the model also sets `userRequestedRange: true`
 * (the user said a height or distance) AND the framing is not "overview",
 * which a fixed range contradicts. See docs/DECISIONS.md.
 * @param {object} args fly_to_location arguments.
 * @returns {{rangeM: number|null, ignored: boolean}}
 */
export function resolveRequestedRange(args = {}) {
  const supplied = args.rangeM != null && args.rangeM !== '' && Number.isFinite(Number(args.rangeM));
  if (!supplied) return { rangeM: null, ignored: false };
  const honored = args.userRequestedRange === true && args.viewMode !== 'overview';
  return honored
    ? { rangeM: clampNumber(Number(args.rangeM), 100, 20000000, 900), ignored: false }
    : { rangeM: null, ignored: true };
}

/**
 * Execute the fly_to_location voice tool. `fly` replaces the camera functions
 * (tests pass fakes); the destination is chosen by `resolveLocationIntent`.
 */
export async function flyToRequestedLocation(viewer, args, {
  onStart = null,
  runImmediate = null,
  beginDeferred = null,
  reassertDeferred = null,
  fly = DEFAULT_FLY,
} = {}) {
  const { rangeM, ignored: rangeIgnored } = resolveRequestedRange(args);
  const intent = resolveLocationIntent(args, { presets: CITY_POIS, normalizeId: normalizeLocationId });
  const resolution = (resolvedBy, resolveReason = intent.reason) => ({
    resolvedBy,
    resolveReason,
    ...(rangeIgnored ? { rangeIgnored: true } : {}),
  });
  const locationId = intent.branch === 'preset' ? intent.locationId : null;
  const immediate = (navigate) => (
    typeof runImmediate === 'function' ? runImmediate(navigate) : navigate()
  );
  const immediateOnStart = typeof runImmediate === 'function' ? null : onStart;
  const cancelled = (label) => ({
    ok: false,
    cancelled: true,
    action: 'fly_to_location',
    label,
  });
  let settleArrival = null;
  const arrival = args.waitForArrival === true
    ? new Promise((resolve) => { settleArrival = resolve; })
    : null;
  const arrivalHooks = arrival ? {
    onComplete: () => settleArrival?.('arrived'),
    onCancel: () => settleArrival?.('cancelled'),
  } : {};
  const afterArrival = async (result, label) => {
    if (!arrival || result?.ok !== true) return result;
    const status = await arrival;
    settleArrival = null;
    return status === 'arrived'
      ? { ...result, arrived: true }
      : cancelled(label);
  };

  if (locationId) {
    const result = immediate(() => fly.flyToPresetLocation(viewer, locationId, {
      ...(rangeM || args.viewMode === 'close'
        ? { range: rangeM || 250 }
        : { viewMode: 'overview' }),
      duration: 2.2,
      onStart: immediateOnStart,
      ...arrivalHooks,
    }));
    if (result === false) return cancelled(CITY_POIS[locationId]?.name || locationId);
    const response = {
      ok: Boolean(result),
      action: 'fly_to_location',
      locationId,
      label: CITY_POIS[locationId]?.name || locationId,
      rangeM: result?.range ? Math.round(result.range) : (rangeM || null),
      navigationMode: rangeM
        ? 'explicit-range'
        : (args.viewMode === 'close' ? 'city-close' : (result?.navigationMode || 'city-overview')),
      ...resolution('preset'),
    };
    return afterArrival(response, response.label);
  }

  // Geocode the query; `extra` adds searchAndFlyTo options (the coordinate agreement check).
  // With `tolerateFailure` a thrown lookup (network/provider error) reads as "no result",
  // because the caller still holds coordinates to fly to; the reason records it.
  const geocode = async (extra = {}, { tolerateFailure = false } = {}) => {
    const generation = typeof beginDeferred === 'function' ? beginDeferred() : null;
    if (generation === false) return { generation, destination: CANCELLED };
    const managedDeferred = typeof reassertDeferred === 'function';
    const lookup = () => fly.searchAndFlyTo(viewer, intent.query, {
      ...(rangeM ? { range: rangeM } : {}),
      forceClose: args.viewMode === 'close',
      // 'overview' frames the geocode viewport even for precise-place results —
      // previously dropped here, so "overview of Zilker Park" flew to a rooftop.
      viewMode: args.viewMode || null,
      duration: 2.2,
      ...arrivalHooks,
      ...extra,
      beforeFly: managedDeferred ? () => reassertDeferred(generation) : null,
      onStart: managedDeferred ? null : onStart,
    });
    try {
      return { generation, destination: await lookup() };
    } catch (error) {
      if (!tolerateFailure) throw error;
      return { generation, destination: null };
    }
  };
  const geocodeResponse = (destination, reason) => afterArrival({
    ok: Boolean(destination),
    action: 'fly_to_location',
    query: intent.query,
    label: destination?.label || intent.query,
    navigationMode: destination?.navigationMode || null,
    rangeM: destination?.rangeM || rangeM || null,
    // A Places-recovery decision explains the destination better than the branch reason.
    ...resolution(destination?.resolvedBy || 'geocode', destination?.resolveReason || reason),
  }, destination?.label || intent.query);

  if (intent.branch === 'coordinates') {
    const { lat: latitude, lon: longitude } = intent.coordinates;
    const coordinateLabel = `${latitude.toFixed(4)}, ${longitude.toFixed(4)}`;
    let reason = intent.reason;
    let generation = null;
    if (shouldGeocodeCoordinateQuery(intent, { viewMode: args.viewMode, rangeM })) {
      const attempt = await geocode({
        acceptDestination: (point) => geocodeAgreesWithCoordinates(intent.coordinates, point),
      }, { tolerateFailure: true });
      if (attempt.destination?.cancelled) return cancelled(intent.query);
      const outcome = coordinateQueryOutcome(attempt.destination);
      if (outcome.useGeocode) return geocodeResponse(attempt.destination, outcome.reason);
      reason = outcome.reason;
      generation = attempt.generation;
    }
    const flyCoordinates = () => fly.flyToLandmark(viewer, latitude, longitude, {
      range: rangeM || 250,
      pitch: -35,
      heading: 0,
      buildingHeight: 0,
      duration: 2.2,
      onStart: immediateOnStart,
      ...arrivalHooks,
    });
    // After a deferred geocode attempt, the fallback flight must still hold that authority.
    const deferredFallback = generation != null && typeof reassertDeferred === 'function';
    if (deferredFallback && reassertDeferred(generation) === false) return cancelled(coordinateLabel);
    const result = deferredFallback ? flyCoordinates() : immediate(flyCoordinates);
    if (result === false) return cancelled(coordinateLabel);
    const response = {
      ok: true,
      action: 'fly_to_location',
      latitude,
      longitude,
      label: coordinateLabel,
      rangeM: Math.round(rangeM || 250),
      navigationMode: rangeM ? 'explicit-range' : 'close-coordinate',
      ...resolution('coordinates', reason),
    };
    return afterArrival(response, response.label);
  }

  const query = intent.query;
  if (intent.branch === 'query') {
    // A query that names a curated preset POI ("the Texas State Capitol", "Golden Gate Bridge")
    // flies to its hand-tuned camera pose — the same beautiful framing as clicking the LOCATIONS
    // panel button — instead of generic geocode framing. An explicit rangeM still overrides distance.
    const poiMatch = findPoiByName(query);
    if (poiMatch) {
      const result = immediate(() => fly.flyToPOI(viewer, poiMatch.cityId, poiMatch.index, {
        duration: 2.2,
        onStart: immediateOnStart,
        ...arrivalHooks,
        ...(rangeM ? { range: rangeM } : {}),
      }));
      const poi = CITY_POIS[poiMatch.cityId]?.pois?.[poiMatch.index];
      if (result === false) return cancelled(poi?.name || query);
      const response = {
        ok: Boolean(result),
        action: 'fly_to_location',
        query,
        label: poi?.name || query,
        navigationMode: rangeM ? 'preset-poi-range' : 'preset-poi',
        rangeM: result?.range ? Math.round(result.range) : (rangeM || null),
        ...resolution('poi'),
      };
      return afterArrival(response, response.label);
    }

    const { destination } = await geocode();
    if (destination?.cancelled) return cancelled(query);
    return geocodeResponse(destination, intent.reason);
  }

  throw new Error('fly_to_location needs a locationId, query, or latitude/longitude');
}
