// src/config/clientEnv.mjs
/**
 * The browser-visible env: the two values the map reads through
 * `import.meta.env.*`, plus the app version.
 *
 * Today Vite bakes them in at build time (`define`). The binary is built once
 * and configured per install, so with `runtime: true` the two env-derived
 * values become reads of `globalThis.__GEV_CLIENT_ENV__`, which the static
 * server sets by injecting a small inline script into each html page.
 *
 * Only `CESIUM_ION_TOKEN` is ever browser-exposed by design, and only on the
 * map page (`index.html`). `GOOGLE_MAPS_API_KEY` never leaves the server: the
 * browser learns only whether the Google proxies can work.
 *
 * @module config/clientEnv
 */

/** Global the runtime payload is published on (also the define expressions' root). */
export const CLIENT_ENV_GLOBAL = '__GEV_CLIENT_ENV__';

/** JS line terminators that are legal in JSON strings (built from code points on purpose). */
const LINE_SEPARATOR = String.fromCodePoint(0x2028);
const PARAGRAPH_SEPARATOR = String.fromCodePoint(0x2029);

/** The only page that receives the Cesium ion token. */
export const TOKEN_PAGE = 'index.html';

/**
 * Whether the server-side Google proxies have a key, computed exactly as
 * vite.config.js does: any non-blank `GOOGLE_MAPS_API_KEY`.
 *
 * @param {Record<string, string|undefined>} env
 * @returns {boolean}
 */
export function googleMapsProxyAvailable(env) {
  return Boolean(String(env.GOOGLE_MAPS_API_KEY ?? '').trim());
}

/**
 * The Vite `define` object for the client bundle.
 *
 * - `runtime: false` reproduces vite.config.js exactly (values baked in; an
 *   unset `CESIUM_ION_TOKEN` stays `undefined`, as `JSON.stringify` leaves it).
 * - `runtime: true` replaces the two env-derived entries with member
 *   expressions on `globalThis.__GEV_CLIENT_ENV__`, so the bundle carries no
 *   key value at all. The app version stays baked in either way.
 *
 * @param {Record<string, string|undefined>} env Server env (read, never copied whole).
 * @param {object} options
 * @param {boolean} [options.runtime=false] Read the env-derived values at page load.
 * @param {string|undefined} options.appVersion package.json version.
 * @returns {Record<string, string|undefined>} Vite `define` entries.
 */
export function clientEnvDefines(env, { runtime = false, appVersion } = {}) {
  const defines = runtime
    ? {
      'import.meta.env.GOOGLE_MAPS_PROXY_AVAILABLE': `globalThis.${CLIENT_ENV_GLOBAL}.GOOGLE_MAPS_PROXY_AVAILABLE`,
      'import.meta.env.CESIUM_ION_TOKEN': `globalThis.${CLIENT_ENV_GLOBAL}.CESIUM_ION_TOKEN`,
    }
    : {
      'import.meta.env.GOOGLE_MAPS_PROXY_AVAILABLE': JSON.stringify(googleMapsProxyAvailable(env)),
      'import.meta.env.CESIUM_ION_TOKEN': JSON.stringify(env.CESIUM_ION_TOKEN),
    };
  defines['import.meta.env.GEV_APP_VERSION'] = JSON.stringify(appVersion);
  return defines;
}

/**
 * The runtime payload for one html page. Only `index.html` (the map) gets the
 * Cesium ion token; every other page gets the Google boolean alone.
 *
 * @param {Record<string, string|undefined>} env Live server env.
 * @param {object} options
 * @param {string} options.page Html file name as served, e.g. `index.html`.
 * @returns {{GOOGLE_MAPS_PROXY_AVAILABLE: boolean, CESIUM_ION_TOKEN?: string}}
 */
export function clientEnvPayload(env, { page } = {}) {
  const payload = { GOOGLE_MAPS_PROXY_AVAILABLE: googleMapsProxyAvailable(env) };
  if (page === TOKEN_PAGE) payload.CESIUM_ION_TOKEN = env.CESIUM_ION_TOKEN;
  return payload;
}

/**
 * JSON for an inline `<script>`: `<` (so neither `</script>` nor `<!--` can
 * appear) and the JS line terminators U+2028/U+2029 are written as escapes.
 *
 * @param {object} payload
 * @returns {string}
 */
export function serializeClientEnv(payload) {
  if (payload === null || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new TypeError(`Client env payload must be a plain object, got ${Array.isArray(payload) ? 'array' : typeof payload}`);
  }
  return JSON.stringify(payload)
    .replace(/</g, '\\u003c')
    .replaceAll(LINE_SEPARATOR, '\\u2028')
    .replaceAll(PARAGRAPH_SEPARATOR, '\\u2029');
}

/** The first opening `<head>` tag (not `<header>`), with any attributes. */
const HEAD_OPEN_TAG = /<head(?=[\s>/])[^>]*>/i;

/**
 * Inserts `<script>globalThis.__GEV_CLIENT_ENV__=…;</script>` right after the
 * opening `<head …>` tag, so it runs before any module script reads it.
 *
 * @param {string} html Page source.
 * @param {object} payload From {@link clientEnvPayload}.
 * @returns {string} Html with the script injected.
 * @throws {Error} When the page has no `<head>` tag.
 */
export function injectClientEnv(html, payload) {
  const match = HEAD_OPEN_TAG.exec(html);
  if (!match) {
    throw new Error(`Cannot inject the client env: no <head> tag in the html (${html.length} chars)`);
  }
  const at = match.index + match[0].length;
  const script = `<script>globalThis.${CLIENT_ENV_GLOBAL}=${serializeClientEnv(payload)};</script>`;
  return html.slice(0, at) + script + html.slice(at);
}
