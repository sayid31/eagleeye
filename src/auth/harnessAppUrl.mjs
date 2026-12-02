// src/auth/harnessAppUrl.mjs
/**
 * Test-harness helper: the map moved from `/` to `/app`, but
 * scripts/track-regression.mjs (4k lines, deliberately untouched) navigates to
 * its `--url` as given. scripts/authCheckout.mjs rewrites the argv before that
 * script reads it, after loading the checkout env.
 *
 * @module auth/harnessAppUrl
 */

/** The map is served at /app; the harness defaults to it. */
export const HARNESS_APP_PATH = '/app';

const FALLBACK_PORT = 4173;

/** @param {string|undefined} value @returns {URL|null} */
function parseUrl(value) {
  try { return value ? new URL(value) : null; } catch { return null; }
}

/** @param {URL} url @returns {string} The URL with `/app` when it names no path. */
function withAppPath(url) {
  const next = new URL(url.toString());
  if (next.pathname === '/') next.pathname = HARNESS_APP_PATH;
  return next.toString();
}

/**
 * Where the harness should open the map. Precedence: explicit `--url`;
 * BETTER_AUTH_URL's origin + /app; http://localhost:$PORT/app; http://localhost:4173/app.
 * A URL that already names a path is kept as given.
 * @param {{argv?: string[], env?: Record<string, string|undefined>}} [input]
 * @returns {string}
 */
export function resolveHarnessAppUrl({ argv = [], env = {} } = {}) {
  const at = argv.indexOf('--url');
  const explicit = parseUrl(at >= 0 ? argv[at + 1] : undefined);
  if (explicit) return withAppPath(explicit);
  const auth = parseUrl(env.BETTER_AUTH_URL);
  if (auth) return `${auth.origin}${HARNESS_APP_PATH}`;
  const port = parseInt(env.PORT, 10);
  return `http://localhost:${Number.isInteger(port) && port > 0 ? port : FALLBACK_PORT}${HARNESS_APP_PATH}`;
}

/**
 * Argv with `--url` set to the resolved app URL (added when absent).
 * @param {string[]} argv process.argv
 * @param {Record<string, string|undefined>} [env] The checkout env (process.env after loading).
 * @returns {string[]} A new argv.
 */
export function applyHarnessAppPath(argv, env = {}) {
  const url = resolveHarnessAppUrl({ argv, env });
  const at = argv.indexOf('--url');
  const next = [...argv];
  if (at >= 0 && argv[at + 1]) next[at + 1] = url;
  else next.push('--url', url);
  return next;
}
