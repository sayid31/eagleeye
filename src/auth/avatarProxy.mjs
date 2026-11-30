// src/auth/avatarProxy.mjs
/**
 * `GET /api/me/avatar` — serves the signed-in user's own Google photo from our
 * origin, so the browser never contacts Google.
 *
 * The upstream URL is never client-supplied: it is the actor's stored
 * `user.image`, accepted only if it passes the allowlist (avatarUrl.mjs). The
 * `v` query parameter is a cache-buster and is ignored. Fetch rules: 5 s
 * timeout, `redirect: 'error'`, 512 KB cap, jpeg/png/webp/gif only. Bytes are
 * cached in memory per user + image hash for 24 h (LRU, 200 entries); a failure
 * is remembered for a minute so a broken upstream is not hammered. Fetches are
 * deliberately not recorded in the Action Log (they are not user actions).
 *
 * @module auth/avatarProxy
 */

import { createHash } from 'node:crypto';
import { registerApiRoute } from './apiRouteRegistry.mjs';
import { avatarVersion, parseAllowedAvatarUrl, sizedAvatarUpstream } from './avatarUrl.mjs';
import { createAvatarCache } from './avatarCache.mjs';

const TTL_MS = 24 * 60 * 60 * 1000;
const FAILURE_TTL_MS = 60 * 1000;
const TIMEOUT_MS = 5000;
export const AVATAR_MAX_BYTES = 512 * 1024;
const IMAGE_TYPE = /^image\/(jpeg|png|webp|gif)$/;
const ERROR_CODES = { 401: 'UNAUTHENTICATED', 404: 'NOT_FOUND', 405: 'METHOD_NOT_ALLOWED' };

function fail(res, status, message) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify({ error: ERROR_CODES[status] ?? 'UPSTREAM_ERROR', message }));
}

/** Reads a body up to `maxBytes`; returns null when it is larger. */
async function readCapped(response, maxBytes) {
  const declared = Number(response.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > maxBytes) return null;
  const chunks = [];
  let total = 0;
  for await (const chunk of response.body ?? []) {
    total += chunk.byteLength;
    if (total > maxBytes) return null;
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

async function fetchPhoto(fetchImpl, upstreamUrl) {
  const upstream = await fetchImpl(upstreamUrl, { redirect: 'error', signal: AbortSignal.timeout(TIMEOUT_MS), headers: { accept: 'image/*' } });
  if (!upstream.ok) {
    await upstream.body?.cancel?.();
    return { status: 502 };
  }
  const type = String(upstream.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
  if (!IMAGE_TYPE.test(type)) {
    await upstream.body?.cancel?.();
    return { status: 502 };
  }
  const body = await readCapped(upstream, AVATAR_MAX_BYTES);
  if (!body || body.length === 0) return { status: 502 };
  return { status: 200, type, body, etag: `"${createHash('sha256').update(body).digest('hex').slice(0, 16)}"` };
}

/**
 * @param {object} [options]
 * @param {typeof fetch} [options.fetchImpl] Upstream fetch (tests inject a fake).
 * @param {{warn: Function}} [options.logger]
 * @param {ReturnType<typeof createAvatarCache>} [options.cache]
 * @returns {(req: any, res: any) => Promise<void>}
 */
export function createAvatarHandler({ fetchImpl = (...args) => globalThis.fetch(...args), logger = console, cache = createAvatarCache() } = {}) {
  const inFlight = new Map();

  function load(key, userId, upstreamUrl) {
    if (!inFlight.has(key)) {
      const job = fetchPhoto(fetchImpl, upstreamUrl)
        .catch((error) => {
          // Error name only: its message can embed the upstream URL.
          logger.warn(`[avatar-proxy] user=${userId} fetch failed (${error?.name || 'Error'})`);
          return { status: 502, logged: true };
        })
        .then((result) => {
          if (result.status !== 200 && !result.logged) logger.warn(`[avatar-proxy] user=${userId} status=${result.status}`);
          cache.set(key, result, result.status === 200 ? TTL_MS : FAILURE_TTL_MS);
          return result;
        })
        .finally(() => inFlight.delete(key));
      inFlight.set(key, job);
    }
    return inFlight.get(key);
  }

  return async function handleAvatar(req, res) {
    if (req.method !== 'GET' && req.method !== 'HEAD') return fail(res, 405, 'Method not allowed');
    const actor = req.gevActor;
    if (!actor?.user) return fail(res, 401, 'Sign in first');
    const userId = String(actor.user.id);
    const allowed = parseAllowedAvatarUrl(actor.user.image);
    if (!allowed) return fail(res, 404, 'No photo');

    const key = `${userId}:${avatarVersion(actor.user.image)}`;
    const entry = cache.get(key) ?? await load(key, userId, sizedAvatarUpstream(allowed));
    if (entry.status !== 200) return fail(res, 502, 'Photo unavailable');

    res.setHeader('Cache-Control', 'private, max-age=86400');
    res.setHeader('ETag', entry.etag);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (String(req.headers?.['if-none-match'] ?? '').split(',').some((tag) => tag.trim() === entry.etag)) {
      res.statusCode = 304;
      return res.end();
    }
    res.statusCode = 200;
    res.setHeader('Content-Type', entry.type);
    res.setHeader('Content-Length', entry.body.length);
    return res.end(req.method === 'HEAD' ? undefined : entry.body);
  };
}

/**
 * Vite-shaped plugin mounting the avatar route (gate `open`; the handler itself requires an actor).
 * @param {Parameters<typeof createAvatarHandler>[0]} [options]
 * @returns {import('vite').Plugin}
 */
export function avatarProxy(options = {}) {
  const install = (middlewares) => registerApiRoute(middlewares, '/api/me/avatar', 'open', createAvatarHandler(options));
  return {
    name: 'gev-avatar-proxy',
    configureServer(server) { install(server.middlewares); },
    configurePreviewServer(server) { install(server.middlewares); },
  };
}
