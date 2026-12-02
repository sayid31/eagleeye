/**
 * cctvOpenDataFetch.mjs — the one fetch the live open-data CCTV catalog packs
 * (Austin, Caltrans districts, TfL) go through. Node-only.
 *
 * Two guards keep one dead upstream from stalling the catalog build:
 *  - a short time-to-headers timeout (CCTV_FEED_RESPONSE_TIMEOUT_MS). An
 *    unreachable host used to cost undici's 10 s connect timeout on every
 *    build (Caltrans, measured 2026-12-02: 2,008 failures, 0 cameras); the
 *    body of a multi-MB list still gets the longer CCTV_SOURCE_FETCH_TIMEOUT_MS.
 *  - per-host failure memory, reusing the Overpass breaker (cooldown ladder
 *    1 → 5 → 15 min) with its own state Map: a host that just failed at the
 *    network level is skipped without a request until its cooldown ends.
 *    An HTTP error status does NOT trip it — the host answered, and one
 *    Caltrans district's 500 must not park the other districts on that host.
 *
 * Messages name the caller's label (e.g. "Caltrans D4"), never a URL.
 */

import {
  overpassEndpointAvailable,
  recordOverpassEndpointFailure,
  recordOverpassEndpointSuccess,
  resetOverpassBreaker,
} from './overpassBreaker.mjs';
import { CCTV_SOURCE_FETCH_TIMEOUT_MS } from './cctvOpenDataTimeout.mjs';

/** Time allowed from request start to response headers (connect + first byte). */
export const CCTV_FEED_RESPONSE_TIMEOUT_MS = 3 * 1000;

/** Live breaker state for the catalog feeds, keyed by upstream host. */
export const _cctvFeedBreakerState = new Map();

/** Forget all feed failure memory (tests, operator resets). */
export function resetCctvFeedBreaker() {
  resetOverpassBreaker({ state: _cctvFeedBreakerState });
}

/** Error raised when a feed host is inside its breaker cooldown. */
export class CctvFeedSkippedError extends Error {
  constructor(label) {
    super(`${label} skipped: its host failed recently (circuit open)`);
    this.name = 'CctvFeedSkippedError';
    this.code = 'CCTV_FEED_CIRCUIT_OPEN';
  }
}

/**
 * Fetches and parses one open-data catalog JSON document.
 *
 * @param {string} url Upstream URL (never logged).
 * @param {object} [options]
 * @param {string} [options.label] Human name used in errors.
 * @param {Record<string,string>} [options.headers]
 * @param {typeof fetch} [options.fetchImpl] Defaults to the global fetch, looked up per call.
 * @param {number} [options.responseTimeoutMs]
 * @param {number} [options.bodyTimeoutMs]
 * @param {Map} [options.state] Breaker state.
 * @param {() => number} [options.now]
 * @returns {Promise<*>} Parsed JSON body.
 * @throws {CctvFeedSkippedError|Error} Skipped, timed out, network error, or HTTP status.
 */
export async function fetchOpenDataJson(url, {
  label = 'CCTV feed',
  headers = { Accept: 'application/json' },
  fetchImpl = (target, init) => globalThis.fetch(target, init),
  responseTimeoutMs = CCTV_FEED_RESPONSE_TIMEOUT_MS,
  bodyTimeoutMs = CCTV_SOURCE_FETCH_TIMEOUT_MS,
  state = _cctvFeedBreakerState,
  now = Date.now,
} = {}) {
  const host = new URL(url).host;
  if (!overpassEndpointAvailable(host, { state, now: now() })) throw new CctvFeedSkippedError(label);
  // One controller for the whole exchange: the response timer, then (once
  // headers arrive) the body timer, so a stalled body read is aborted too.
  const controller = new AbortController();
  const arm = (ms, what) => setTimeout(
    () => controller.abort(new Error(`${label} ${what} timed out after ${ms} ms`)), ms,
  );
  // Races the abort too, so a fetch that ignores its signal still times out.
  const aborted = new Promise((_, reject) => {
    controller.signal.addEventListener('abort', () => reject(controller.signal.reason), { once: true });
  });
  aborted.catch(() => {}); // observed below via race; never an unhandled rejection
  let timer = arm(responseTimeoutMs, 'response');
  let resp;
  try {
    resp = await Promise.race([fetchImpl(url, { headers, signal: controller.signal }), aborted]);
  } catch (err) {
    clearTimeout(timer);
    const reason = controller.signal.aborted ? controller.signal.reason : err;
    // Concurrent requests to one host (four Caltrans districts) fail together;
    // only the first climbs the cooldown ladder.
    if (overpassEndpointAvailable(host, { state, now: now() })) {
      recordOverpassEndpointFailure(host, { state, now: now() });
    }
    throw new Error(`${label} unreachable: ${reason?.message || reason}`, { cause: reason });
  }
  clearTimeout(timer);
  recordOverpassEndpointSuccess(host, { state });
  if (!resp.ok) throw new Error(`${label} HTTP ${resp.status}`);
  timer = arm(bodyTimeoutMs, 'body');
  try {
    return await Promise.race([resp.json(), aborted]);
  } finally {
    clearTimeout(timer);
  }
}
