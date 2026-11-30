// src/lib/avatarModel.js
/**
 * Pure avatar rules shared by the landing (vanilla) and the React surfaces; import with a relative path.
 * Only accounts that signed in with Google have a photo (`avatarUrl` from `/api/me`); everyone else gets initials.
 *
 * @module lib/avatarModel
 */

/**
 * Two-letter initials from a display name, falling back to the email's local part.
 * @param {{name?: string, email?: string} | null | undefined} user
 * @returns {string}
 */
export function initialsFor(user) {
  const source = String(user?.name ?? '').trim() || String(user?.email ?? '').split('@')[0];
  const words = source.split(/[\s._-]+/).filter(Boolean);
  if (words.length === 0) return '?';
  const letters = words.length === 1 ? [...words[0]].slice(0, 2) : [[...words[0]][0], [...words[1]][0]];
  return letters.join('').toLocaleUpperCase('en');
}

/**
 * The photo URL to render, or `null` for initials. Accepts only a same-origin path (`/api/me/avatar?v=…`), never an
 * absolute or protocol-relative URL.
 * @param {{avatarUrl?: string | null} | null | undefined} user
 * @returns {string | null}
 */
export function avatarSrc(user) {
  const url = user?.avatarUrl;
  if (typeof url !== 'string' || !url.startsWith('/') || url.startsWith('//') || url.includes('\\')) return null;
  return url;
}
