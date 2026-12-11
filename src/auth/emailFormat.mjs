// src/auth/emailFormat.mjs
/**
 * The one email-format rule shared by the browser forms and the server boundary, so both always agree. Pure.
 * Deliberately pragmatic (not full RFC 5322): `local@domain.tld`, no spaces, dotted domain, Unicode letters allowed.
 *
 * @module auth/emailFormat
 */

const MAX_EMAIL = 254;
const MAX_LOCAL = 64;
const MAX_LABEL = 63;
const LOCAL_PART = /^[\p{L}\p{N}!#$%&'*+/=?^_`{|}~-]+(?:\.[\p{L}\p{N}!#$%&'*+/=?^_`{|}~-]+)*$/u;
const DOMAIN_LABEL = /^[\p{L}\p{N}](?:[\p{L}\p{N}-]*[\p{L}\p{N}])?$/u;

/**
 * Whether `value` looks like a deliverable address (surrounding spaces are ignored; case is irrelevant).
 * @param {unknown} value
 * @returns {boolean}
 */
export function isValidEmail(value) {
  if (typeof value !== 'string') return false;
  const email = value.trim();
  if (email.length === 0 || email.length > MAX_EMAIL) return false;
  const parts = email.split('@');
  if (parts.length !== 2) return false;
  const [local, domain] = parts;
  if (local.length > MAX_LOCAL || !LOCAL_PART.test(local)) return false;
  const labels = domain.split('.');
  if (labels.length < 2) return false;
  if (labels.some((label) => label.length > MAX_LABEL || !DOMAIN_LABEL.test(label))) return false;
  return labels[labels.length - 1].length >= 2;
}

/**
 * Which problem (if any) an email field has right now.
 * @param {string} value Raw field value.
 * @returns {'required' | 'invalid' | null}
 */
export function validateEmail(value) {
  if (String(value ?? '').trim() === '') return 'required';
  return isValidEmail(value) ? null : 'invalid';
}

/**
 * Message to show under an email field: validated on blur (`touched`) and on submit, never while the first
 * entry is still being typed; once shown it follows every keystroke. An empty field only complains on submit.
 * @param {string} value
 * @param {{touched?: boolean, submitted?: boolean}} state
 * @param {{required: string, invalid: string}} messages
 * @returns {string | null}
 */
export function emailFieldError(value, { touched = false, submitted = false }, messages) {
  if (!touched && !submitted) return null;
  const problem = validateEmail(value);
  if (problem === 'required') return submitted ? messages.required : null;
  return problem ? messages[problem] : null;
}
