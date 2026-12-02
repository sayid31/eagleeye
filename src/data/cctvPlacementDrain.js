// src/data/cctvPlacementDrain.js — starts and re-plans the CCTV geometry
// drain around the view, and publishes in-view readiness.
//
// Readiness (the Loading pill, getStats().loading) covers only the cameras in
// view (cctvPlacementPriority.js); the rest of the catalog keeps placing in the
// background, nearest first, re-planned on moveEnd. The per-batch drain itself
// lives in cctvGeometryQueue.js.

import * as Cesium from 'cesium';
import { refreshAmbientCards } from './cctvAmbientCards.js';
import { getActiveRecord, refreshCoverageStyles } from './cctvCoverage.js';
import { createGeometryProgressNotifier, processGeometryBatch, stopGeometryLoadQueue } from './cctvGeometryQueue.js';
import { CCTV_REPRIORITIZE_THROTTLE_MS, createPlacementReadiness, planPlacement } from './cctvPlacementPriority.js';
import { notifyListeners } from './cctvPublicState.js';
import { S } from './cctvState.js';

/**
 * Reads the placement view from the Cesium camera: its ground point and the
 * visible rectangle, both in degrees. Either may be null (no viewer, or the
 * view reaches past the horizon — computeViewRectangle returns undefined).
 * @param {Cesium.Viewer|null} viewer
 * @returns {{ref: {lat:number, lon:number}|null, rect: Object|null}}
 */
export function readPlacementView(viewer) {
  const camera = viewer?.camera;
  const carto = camera?.positionCartographic;
  const ref = carto
    ? { lat: Cesium.Math.toDegrees(carto.latitude), lon: Cesium.Math.toDegrees(carto.longitude) }
    : null;
  let rect = null;
  try {
    const r = camera?.computeViewRectangle?.();
    if (r) {
      rect = {
        west: Cesium.Math.toDegrees(r.west),
        south: Cesium.Math.toDegrees(r.south),
        east: Cesium.Math.toDegrees(r.east),
        north: Cesium.Math.toDegrees(r.north),
      };
    }
  } catch (err) {
    // A camera mid-teardown can throw here; placement falls back to distance only.
    console.warn('[Data:CCTV] view rectangle unavailable for placement order:', err?.message || err);
  }
  return { ref, rect };
}

/** Current placement view, falling back to the active camera's position. */
function currentPlacementView(active) {
  const view = readPlacementView(S._viewer);
  if (!view.ref && active) view.ref = { lat: active.camera.lat, lon: active.camera.lon };
  return { ...view, active };
}

/** Installs a ready set for the current drain and mirrors its counts. */
function setPlacementReadiness(readySet) {
  S._geoReadiness = createPlacementReadiness(readySet, S._geoPlaced);
  S._geoLoadTotal = S._geoReadiness.total;
  S._geoLoadDone = S._geoReadiness.placedCount();
}

/**
 * Publishes readiness once: the pill clears and stats stop saying "loading"
 * while the background drain continues. Coverage and cards refresh here so
 * the in-view cameras get full density without waiting for the whole catalog.
 */
export function publishPlacementReady() {
  if (!S._geoLoading) return;
  S._geoLoading = false;
  S._geoLoadDone = S._geoLoadTotal;
  if (S._enabled) {
    refreshCoverageStyles();
    refreshAmbientCards();
  }
  notifyListeners();
}

/**
 * Starts the initial staggered load: active camera first, then the cameras in
 * view, then everything else nearest-first. The layer reports loading only
 * until the in-view (ready) set is placed; the rest drains in the background.
 */
export function startGeometryLoadQueue() {
  stopGeometryLoadQueue();
  // Fresh drain → fresh one-shot completion pass: re-arm the tiles-ready
  // latch so update() can complete any records this drain leaves unresolved.
  S._tilesReadyReenqueued = false;
  if (!S._records.length) return;
  const plan = planPlacement(S._records, S._records, currentPlacementView(getActiveRecord()));
  S._geoQueue = plan.queue;
  S._geoInitialDrain = true;
  setPlacementReadiness(plan.readySet);
  S._geoLoading = !S._geoReadiness.isReady();
  S._geoProgressNotifier = createGeometryProgressNotifier(notifyListeners);
  S._geoQueueTimer = setTimeout(processGeometryBatch, 0);
}

/**
 * Re-orders the live drain for the view the operator just settled on
 * (camera.moveEnd), throttled to one pass per CCTV_REPRIORITIZE_THROTTLE_MS.
 * While the layer still reports loading, the ready set follows the new view
 * too; cameras already placed count as placed.
 * @param {number} [now=Date.now()]
 * @returns {boolean} Whether the queue was re-planned.
 */
export function reprioritizeGeometryQueue(now = Date.now()) {
  if (!S._viewer || !S._geoQueue.length) return false;
  if (now - S._geoLastReprioritizeAt < CCTV_REPRIORITIZE_THROTTLE_MS) return false;
  S._geoLastReprioritizeAt = now;
  const plan = planPlacement(S._records, S._geoQueue, currentPlacementView(getActiveRecord()));
  S._geoQueue = plan.queue;
  if (S._geoLoading) {
    setPlacementReadiness(plan.readySet);
    if (S._geoReadiness.isReady()) publishPlacementReady();
    else notifyListeners();
  }
  return true;
}
