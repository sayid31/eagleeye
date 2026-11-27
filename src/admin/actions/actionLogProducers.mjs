// src/admin/actions/actionLogProducers.mjs
/**
 * Server-side producers of the Action Log: sign-in, sign-out and the admin
 * audit mirror. Each maps a server fact to an Action Log event carrying codes
 * only — never an email, an email hash, a target id or a free-text summary.
 * The actor is the acting userId (null for a sign-in by an unknown account).
 *
 * @module admin/actions/actionLogProducers
 */

import { recordServerAction } from './actionLogStore.mjs';

/**
 * A `login_log` row → `auth.sign_in` (reason code on a failure; nothing else).
 * @param {{userId?: string|null, success: boolean, reason?: string|null}} row
 */
export function recordSignIn(row, record = recordServerAction) {
  const event = { feature: 'auth', action: 'sign_in', origin: 'api', outcome: row.success ? 'ok' : 'fail', result: row.success ? {} : { reason: row.reason } };
  return record(event, { actor: row.userId ?? null });
}

/**
 * @param {{user?: {id?: string}, role?: string}|null} actor Resolved before the sign-out cleared the session.
 * @param {boolean} ok Whether the sign-out request succeeded.
 */
export function recordSignOut(actor, ok, record = recordServerAction) {
  if (!actor?.user?.id) return false;
  return record({ feature: 'auth', action: 'sign_out', origin: 'api', outcome: ok ? 'ok' : 'fail' }, { actor: String(actor.user.id), role: actor.role });
}

/**
 * An `audit_log` row (account management) → `admin.audit`: the action code and target type only.
 * @param {{action: string, actorId?: string|null, actorRole?: string|null, targetType?: string|null}} row
 */
export function mirrorAuditRow(row, record = recordServerAction) {
  return record(
    { feature: 'admin', action: 'audit', origin: 'api', outcome: 'ok', args: { code: row.action, ...(row.targetType ? { targetType: row.targetType } : {}) } },
    { actor: row.actorId ?? null, role: row.actorRole ?? null },
  );
}

/**
 * A sanitized owner-audit entry (key changes, log clears, …) → `admin.audit`.
 * The entry has no target type; the provider (or else its source) stands in for it.
 * @param {{event: string, actor?: string, provider?: string, source?: string}} entry
 */
export function mirrorAdminAudit(entry, record = recordServerAction) {
  const targetType = entry.provider ? 'provider' : entry.source;
  return record(
    { feature: 'admin', action: 'audit', origin: 'api', outcome: 'ok', args: { code: entry.event, ...(targetType ? { targetType } : {}) } },
    { actor: entry.actor ?? null },
  );
}
