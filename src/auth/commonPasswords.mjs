// src/auth/commonPasswords.mjs
/**
 * NIST SP 800-63B "commonly used passwords" check against a bundled local list (no network, no HIBP; see
 * docs/DECISIONS.md). Shared by the server (enforcement) and the browser (live checklist).
 *
 * @module auth/commonPasswords
 */

import { COMMON_PASSWORDS_TEXT } from './commonPasswords.data.mjs';

/** Shortest stripped base accepted as a common word, so "a" + 13 digits is not flagged. */
const MIN_BASE_LENGTH = 4;
/** Lowercased list, built once on first use. */
let commonSet = null;

/**
 * Whether the password is on the common list, ignoring case, or is a listed password plus trailing digits/symbols
 * (e.g. "Password2024!").
 * @param {unknown} password
 * @returns {boolean}
 */
export function isCommonPassword(password) {
  const value = typeof password === 'string' ? password.trim().toLowerCase() : '';
  if (!value) return false;
  commonSet ??= new Set(COMMON_PASSWORDS_TEXT.split('\n'));
  if (commonSet.has(value)) return true;
  const base = value.replace(/[^\p{L}]+$/u, '');
  return base.length >= MIN_BASE_LENGTH && base !== value && commonSet.has(base);
}
