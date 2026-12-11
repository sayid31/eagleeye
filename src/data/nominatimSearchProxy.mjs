// src/data/nominatimSearchProxy.mjs
/**
 * `/api/nominatim/search` — forward geocode (place name -> candidates) via
 * Nominatim, for the search box, voice fly-to and voice Radio (see
 * src/geocodeProvider.js).
 *
 * Moved verbatim out of vite.config.js so the standalone server can mount it
 * without Vite; vite.config.js re-exports `nominatimSearchProxy` for
 * src/nominatimSearchProxy.test.mjs.
 *
 * Node-only, never bundled for the browser.
 *
 * @module data/nominatimSearchProxy
 */

import {
  queuedNominatimFetch,
  fetchRegionalJson,
  NOMINATIM_HEADERS,
} from './regionalProxyHandlers.mjs';
import { nominatimSearchRateLimiter, enforceOptInRateLimit } from '../server/proxyInfra.mjs';
import { registerApiRoute } from '../auth/apiRouteRegistry.mjs';

/** Candidates asked per search: enough to hold the real place beside view-biased namesakes. */
export const NOMINATIM_SEARCH_LIMIT = 5;
/** Label language of the answers: the UI is English, so place names come back in English. */
export const NOMINATIM_SEARCH_LANGUAGE = 'en';

/**
 * Forward-search (place name -> candidates) via Nominatim, for
 * `nominatimSearchProxy()` below. The caller (src/geocodeProvider.js) picks by
 * name among the top few hits, so it gets up to `NOMINATIM_SEARCH_LIMIT` with
 * their alternative names (`namedetails`, e.g. "Monas"), labelled in English
 * (the UI language). Shares the same request queue/throttle as
 * `fetchRegionalPlace` (reverse geocode, src/data/regionalProxyHandlers.mjs)
 * via the imported `queuedNominatimFetch`/`fetchRegionalJson`/
 * `NOMINATIM_HEADERS` — it must not spin up a second, independent Nominatim
 * throttle.
 */
function fetchNominatimSearch(query, viewbox) {
  return queuedNominatimFetch(async () => {
    const params = new URLSearchParams({
      q: query,
      format: 'jsonv2',
      addressdetails: '1',
      limit: String(NOMINATIM_SEARCH_LIMIT),
      namedetails: '1',
      'accept-language': NOMINATIM_SEARCH_LANGUAGE,
    });
    if (viewbox) params.set('viewbox', viewbox);
    return fetchRegionalJson(`https://nominatim.openstreetmap.org/search?${params}`, {
      headers: NOMINATIM_HEADERS,
    });
  });
}

/**
 * An upstream error message safe to log: any URL query (which would carry the
 * searched place) is cut, and the text is capped.
 * @param {unknown} error
 * @returns {string}
 */
function upstreamReason(error) {
  const message = String(error?.message ?? error ?? 'unknown error');
  return message.replace(/\?[^\s'"]*/g, '?…').slice(0, 200);
}

/**
 * Vite plugin: forward-geocode via Nominatim (search box, voice fly-to, voice
 * Radio — see src/geocodeProvider.js), gated by the `premium` toggle. Server-side because Nominatim's usage
 * policy requires a custom User-Agent, which browser `fetch` cannot set.
 */
export function nominatimSearchProxy() {
  function install(middlewares) {
    registerApiRoute(middlewares, '/api/nominatim/search', 'premium', async (req, res) => {
      if (req.method !== 'GET') {
        res.statusCode = 405;
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ error: 'Method not allowed' }));
        return;
      }
      if (!enforceOptInRateLimit(nominatimSearchRateLimiter(), req, res)) return;

      const url = new URL(req.url || '', 'http://localhost');
      const query = String(url.searchParams.get('q') || '').trim();
      if (!query) {
        res.statusCode = 400;
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ error: 'A non-empty q is required' }));
        return;
      }
      const viewbox = url.searchParams.get('viewbox') || null;

      try {
        const results = await fetchNominatimSearch(query, viewbox);
        res.statusCode = 200;
        res.setHeader('Content-Type', 'application/json');
        res.setHeader('Cache-Control', 'no-store');
        res.end(JSON.stringify(Array.isArray(results) ? results : []));
      } catch (error) {
        // Route + upstream reason only: the query is place text a person typed or spoke.
        console.error(`[nominatim] GET /api/nominatim/search upstream failed: ${upstreamReason(error)}`);
        res.statusCode = 502;
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ error: 'Nominatim search is temporarily unavailable' }));
      }
    });
  }

  return {
    name: 'nominatim-search-proxy',
    configureServer(server) {
      install(server.middlewares);
    },
    configurePreviewServer(server) {
      install(server.middlewares);
    },
  };
}
