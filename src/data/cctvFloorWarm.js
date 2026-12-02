// src/data/cctvFloorWarm.js — batched floor-height warm-up for the CCTV
// geometry drain.
//
// Each placed camera used to warm its own floor cell (`warmGroundFloor([point])`
// inside updateRecordGeometry). The shared warm queue only coalesces cells
// that arrive while a request is in flight, so a 4-per-120 ms drain sent
// ~1,500 single- or few-point `GET /api/terrain/heights` per toggle. The drain
// now warms the cameras it is ABOUT to place in one request of up to
// CCTV_FLOOR_WARM_BATCH points, ahead of the placement head. A camera whose
// batch failed falls back to the old per-camera warm on its own visit.
// See docs/DECISIONS.md 2026-12-02 "CCTV floor-height batches".

/** @constant {number} Records warmed per request. Matches terrainHeights.js
 *  CHUNK_SIZE (200 points, the client's URL-length-safe chunk; the route
 *  itself accepts 2,000), so one batch is exactly one request. */
export const CCTV_FLOOR_WARM_BATCH = 200;

/** @constant {number} How far ahead of the placement head a cold record
 *  triggers the next batch (~1.2 s of placement at 4 per 120 ms), so floors
 *  usually land before their cameras are placed. */
export const CCTV_FLOOR_WARM_LOOKAHEAD = 40;

/**
 * The next records to warm, or [] when the lookahead window is already
 * covered. Only queued (about-to-be-placed) records are considered, in queue
 * order, and never more than `limit`.
 *
 * @param {Object[]} queue Placement queue (head first).
 * @param {Map<Object, 'pending'|'ok'|'failed'>} warmState Per-record warm state for this drain.
 * @param {{lookahead?: number, limit?: number}} [options]
 * @returns {Object[]} Records to warm in one request.
 */
export function nextFloorWarmBatch(queue, warmState, {
  lookahead = CCTV_FLOOR_WARM_LOOKAHEAD,
  limit = CCTV_FLOOR_WARM_BATCH,
} = {}) {
  if (!Array.isArray(queue) || !queue.length) return [];
  const window = queue.slice(0, Math.max(1, lookahead));
  if (!window.some((record) => !warmState.has(record))) return [];
  const batch = [];
  for (const record of queue) {
    if (batch.length >= limit) break;
    if (!warmState.has(record)) batch.push(record);
  }
  return batch;
}

/**
 * Warms one batch and records the outcome per record: 'ok' when its floor
 * cell is warm afterwards, 'failed' otherwise (or when the request throws).
 * Never throws; the caller fires and forgets.
 *
 * @param {Object[]} records Records with `camera.lat`/`camera.lon`.
 * @param {Object} deps
 * @param {Map<Object, string>} deps.warmState Mutated with the outcome.
 * @param {(points: Array<{lat:number, lon:number}>) => Promise<void>} deps.resolve
 *   Batch resolver (resolveGroundFloorCells: dedupes to coarse cells, one request).
 * @param {(lat: number, lon: number) => boolean} deps.isWarm Whether a floor is known.
 * @returns {Promise<{ok: number, failed: number}>}
 */
export async function warmFloorBatch(records, { warmState, resolve, isWarm }) {
  const list = Array.isArray(records) ? records : [];
  for (const record of list) warmState.set(record, 'pending');
  let threw = false;
  try {
    await resolve(list.map((record) => ({ lat: record.camera.lat, lon: record.camera.lon })));
  } catch (err) {
    threw = true;
    console.warn('[Data:CCTV] floor-height batch failed; cameras fall back to per-camera warm:',
      err?.message || err);
  }
  let ok = 0;
  for (const record of list) {
    if (warmState.get(record) !== 'pending') continue; // drain restarted meanwhile
    const warm = !threw && isWarm(record.camera.lat, record.camera.lon);
    warmState.set(record, warm ? 'ok' : 'failed');
    if (warm) ok += 1;
  }
  return { ok, failed: list.length - ok };
}

/**
 * Whether a visit should warm its own floor (the pre-batch per-camera path):
 * only when no batch covered the record or its batch failed. A record whose
 * batch is in flight or succeeded never sends its own request.
 * @param {string|undefined} state Warm state of the record.
 * @returns {boolean}
 */
export function visitWarmsOwnFloor(state) {
  return state === undefined || state === 'failed';
}
