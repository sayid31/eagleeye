// src/auth/avatarUrl.mjs
/**
 * Pure rules for the signed-in user's Google profile photo: which stored
 * `user.image` values are trusted upstreams, the cache-busting `v` hash that
 * `/api/me` publishes, and the size rewrite the avatar proxy applies.
 *
 * Only Google's photo CDN is allowed (`lh3.googleusercontent.com`, which
 * Better Auth stores from Google's `picture` claim, plus the sibling
 * `lhN.googleusercontent.com` hosts Google also serves photos from).
 *
 * @module auth/avatarUrl
 */

import { createHash } from 'node:crypto';

/** Same-origin route that serves the actor's own photo. */
export const AVATAR_ROUTE = '/api/me/avatar';
/** Edge length (px) requested from Google: 2x a 64 px avatar. */
export const AVATAR_PX = 128;
const GOOGLE_PHOTO_HOST = /^[a-z0-9-]+\.googleusercontent\.com$/;
const SIZE_SUFFIX = /=s\d+(?=(?:-[a-z0-9]+)*$)/i;

/**
 * Validates a stored image URL against the upstream allowlist.
 * https only, no credentials, no custom port, host `*.googleusercontent.com`.
 *
 * @param {unknown} value Stored `user.image`.
 * @returns {URL | null} Parsed URL when allowlisted, else null.
 */
export function parseAllowedAvatarUrl(value) {
  if (typeof value !== 'string' || value.length === 0 || value.length > 2048) return null;
  let url;
  try {
    url = new URL(value);
  } catch {
    return null; // not a URL at all: treated as "no photo"
  }
  if (url.protocol !== 'https:' || url.username || url.password || url.port) return null;
  return GOOGLE_PHOTO_HOST.test(url.hostname) ? url : null;
}

/**
 * Short stable hash of the stored URL: the `v` cache-buster and part of the server cache key.
 * @param {string} image Stored `user.image`.
 * @returns {string} 8 hex characters.
 */
export function avatarVersion(image) {
  return createHash('sha256').update(String(image)).digest('hex').slice(0, 8);
}

/**
 * The `avatarUrl` field of `/api/me`.
 * @param {unknown} image Stored `user.image`.
 * @returns {string | null} `/api/me/avatar?v=<hash>` for an allowlisted photo, else null.
 */
export function avatarUrlFor(image) {
  return parseAllowedAvatarUrl(image) ? `${AVATAR_ROUTE}?v=${avatarVersion(image)}` : null;
}

/**
 * Rewrites a Google size suffix (`=s96-c`) to the proxy's size (`=s128-c`); other URLs pass through.
 * @param {URL} url Allowlisted URL.
 * @returns {string} Upstream URL to fetch.
 */
export function sizedAvatarUpstream(url) {
  const href = url.href;
  return SIZE_SUFFIX.test(href) ? href.replace(SIZE_SUFFIX, `=s${AVATAR_PX}`) : href;
}
