/**
 * Client-side checks and messages of the change-password form. Pure. The
 * server enforces the same policy (`validatePassword` in the change-password
 * before-hook, which also forces `revokeOtherSessions`); this only gives the
 * precise message, next to the right field, before a round-trip.
 *
 * @module login/changePasswordView
 */

import { PASSWORD_MAX, evaluatePasswordRules, minPasswordLength, validatePassword } from '../auth/passwordPolicy.mjs';
import { PASSWORD_COPY, PASSWORD_ERRORS } from '../copy/en/login.js';

/** @typedef {'current' | 'next' | 'confirm'} PasswordField */
/** @typedef {{field: PasswordField | null, message: string}} PasswordIssue `field` null = a form-level message. */

/**
 * The live checklist under the new-password field: each requirement with its state (neutral while nothing is typed,
 * else unmet or met). The minimum comes from the shared policy (12 for user, 15 for admin and super_admin).
 * @param {{currentPassword: string, newPassword: string, confirm: string}} input
 * @param {{email?: string, name?: string, role?: string}} [identity]
 * @returns {Array<{id: 'length' | 'max' | 'identity' | 'common' | 'different' | 'match', label: string, state: 'neutral' | 'unmet' | 'met', met: boolean}>}
 */
export function passwordRequirements({ currentPassword, newPassword, confirm }, identity = {}) {
  const typed = newPassword.length > 0;
  const state = (ok) => (!typed ? 'neutral' : ok ? 'met' : 'unmet');
  const policy = Object.fromEntries(evaluatePasswordRules(newPassword, identity).map((rule) => [rule.id, rule.state]));
  const rows = [
    { id: 'length', label: PASSWORD_COPY.requirementLength(minPasswordLength(identity.role)), state: policy.min },
    ...(policy.max ? [{ id: 'max', label: PASSWORD_COPY.requirementMax(PASSWORD_MAX), state: policy.max }] : []),
    { id: 'identity', label: PASSWORD_COPY.requirementIdentity, state: policy.identity },
    { id: 'common', label: PASSWORD_COPY.requirementCommon, state: policy.common },
    { id: 'different', label: PASSWORD_COPY.requirementDifferent, state: state(newPassword !== currentPassword) },
    { id: 'match', label: PASSWORD_COPY.requirementMatch, state: state(confirm === newPassword) },
  ];
  return rows.map((row) => ({ ...row, met: row.state === 'met' }));
}

/**
 * @param {{currentPassword: string, newPassword: string, confirm: string}} input
 * @param {{email?: string, name?: string, role?: string}} [identity] The signed-in account.
 * @returns {PasswordIssue | null} The first problem and its field, or null when the form may be sent.
 */
export function changePasswordIssue({ currentPassword, newPassword, confirm }, identity = {}) {
  if (!currentPassword) return { field: 'current', message: PASSWORD_ERRORS.CURRENT_REQUIRED };
  const verdict = validatePassword(newPassword, identity);
  if (!verdict.ok) {
    if (verdict.reason === 'too_short') return { field: 'next', message: PASSWORD_ERRORS.TOO_SHORT(verdict.min) };
    if (verdict.reason === 'too_long') return { field: 'next', message: PASSWORD_ERRORS.TOO_LONG };
    if (verdict.reason === 'too_common') return { field: 'next', message: PASSWORD_ERRORS.TOO_COMMON };
    return { field: 'next', message: PASSWORD_ERRORS.MATCHES_IDENTITY };
  }
  if (newPassword === currentPassword) return { field: 'next', message: PASSWORD_ERRORS.SAME_AS_CURRENT };
  if (newPassword !== confirm) return { field: 'confirm', message: PASSWORD_ERRORS.MISMATCH };
  return null;
}

/**
 * A refused change-password call, placed on the field it is about (a wrong current password) or on the form.
 * @param {{status?: number, code?: string}} failure From `changePassword()` in authClientApi.
 * @returns {PasswordIssue}
 */
export function changePasswordFailure({ status, code } = {}) {
  if (status === 401) return { field: null, message: PASSWORD_ERRORS.SESSION_EXPIRED };
  if (status === 429) return { field: null, message: PASSWORD_ERRORS.RATE_LIMITED };
  if (code === 'INVALID_PASSWORD') return { field: 'current', message: PASSWORD_ERRORS.INVALID_PASSWORD };
  if (code === 'PASSWORD_TOO_LONG') return { field: 'next', message: PASSWORD_ERRORS.TOO_LONG };
  if (code === 'PASSWORD_WEAK' || code === 'PASSWORD_TOO_SHORT') return { field: 'next', message: PASSWORD_ERRORS.PASSWORD_WEAK };
  if (code === 'CREDENTIAL_ACCOUNT_NOT_FOUND') return { field: null, message: PASSWORD_ERRORS.CREDENTIAL_ACCOUNT_NOT_FOUND };
  return { field: null, message: PASSWORD_ERRORS.GENERIC };
}
