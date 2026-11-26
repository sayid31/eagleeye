// src/admin/audit/adminAuditLog.mjs
/**
 * Append-only owner audit trail (`.gev-cache/admin-audit.jsonl`): key changes,
 * connection tests, settings saves and log clears, read by /admin → Audit Log.
 * `actor` is the Better Auth user id of whoever made the change.
 *
 * Privacy rule enforced here, not by callers: an entry keeps only an allowlist
 * of fields whose values are short codes, user ids or ENV VAR NAMES. No key
 * value, no email, no request body can be recorded, whatever a caller passes.
 *
 * Writes never throw (an audit failure must not fail the change it records);
 * a failure is reported once per call on the console, without the entry.
 *
 * @module admin/audit/adminAuditLog
 */

import fs from 'node:fs';
import path from 'node:path';
import { runtimeCacheDir } from '../../server/runtimeRoot.mjs';

/**
 * Default location: `<cwd>/.gev-cache/admin-audit.jsonl` (gitignored), resolved
 * when called so a later `process.chdir` into the app root is honored.
 * @param {{cwd?: string}} [options]
 * @returns {string}
 */
export function defaultAdminAuditPath({ cwd = process.cwd() } = {}) {
  return path.join(runtimeCacheDir({ cwd }), 'admin-audit.jsonl');
}
/** Lines kept; older lines are dropped when the file grows past twice this. */
export const AUDIT_MAX_LINES = 2000;

const CODE = /^[A-Za-z0-9_.:-]{1,64}$/;
const ENV_NAME = /^[A-Z][A-Z0-9_]{0,63}$/;
const FIELDS = {
  event: (v) => (CODE.test(String(v)) ? String(v) : null),
  source: (v) => (CODE.test(String(v)) ? String(v) : null),
  provider: (v) => (CODE.test(String(v)) ? String(v) : null),
  result: (v) => (CODE.test(String(v)) ? String(v) : null),
  // User ids are opaque Better Auth ids; an email cannot pass (no '@').
  actor: (v) => (typeof v === 'string' && CODE.test(v) ? v : null),
  httpStatus: (v) => (Number.isInteger(v) && v >= 100 && v < 600 ? v : null),
  saved: (v) => namesOnly(v),
  removed: (v) => namesOnly(v),
  sections: (v) => codesOnly(v),
};

function codesOnly(value) {
  if (!Array.isArray(value)) return null;
  const codes = value.filter((c) => typeof c === 'string' && CODE.test(c)).slice(0, 12);
  return codes.length ? codes : null;
}

function namesOnly(value) {
  if (!Array.isArray(value)) return null;
  const names = value.filter((n) => typeof n === 'string' && ENV_NAME.test(n));
  return names.length ? names : null;
}

/**
 * Reduce a caller's event to the allowlisted, code-only shape.
 * @param {Record<string, unknown>} input
 * @param {Date} at
 * @returns {Record<string, unknown> | null} null when there is no valid `event`.
 */
export function sanitizeAuditEntry(input, at) {
  const entry = { at: at.toISOString() };
  for (const [field, clean] of Object.entries(FIELDS)) {
    if (input?.[field] === undefined) continue;
    const value = clean(input[field]);
    if (value !== null) entry[field] = value;
  }
  return entry.event ? entry : null;
}

/**
 * @param {{filePath?: string, fileSystem?: typeof fs, now?: () => Date, maxLines?: number,
 *   onRecord?: (entry: object) => void}} [options] `onRecord` receives each sanitized
 *   entry (the Server Log mirrors audit events until the Audit Log page exists).
 */
export function createAdminAuditLog({
  filePath = defaultAdminAuditPath(), fileSystem = fs, now = () => new Date(), maxLines = AUDIT_MAX_LINES, onRecord,
} = {}) {
  function trim() {
    const lines = fileSystem.readFileSync(filePath, 'utf8').split('\n').filter(Boolean);
    if (lines.length <= maxLines * 2) return;
    fileSystem.writeFileSync(filePath, `${lines.slice(-maxLines).join('\n')}\n`, { mode: 0o600 });
  }

  /** @param {Record<string, unknown>} input */
  function record(input) {
    const entry = sanitizeAuditEntry(input, now());
    if (!entry) return false;
    onRecord?.(entry);
    try {
      fileSystem.mkdirSync(path.dirname(filePath), { recursive: true });
      fileSystem.appendFileSync(filePath, `${JSON.stringify(entry)}\n`, { mode: 0o600 });
      trim();
      return true;
    } catch (error) {
      console.warn(`[admin-audit] could not record ${entry.event}: ${error?.code || 'write failed'}`);
      return false;
    }
  }

  /**
   * Newest first; unreadable lines are skipped. `prefix` keeps events whose
   * code starts with it (e.g. 'keys.'); `offset` pages.
   * @param {number | {limit?: number, offset?: number, prefix?: string}} [options] A number = limit.
   */
  function list(options = 100) {
    const { limit = 100, offset = 0, prefix = '' } = typeof options === 'number' ? { limit: options } : options;
    let text;
    try {
      text = fileSystem.readFileSync(filePath, 'utf8');
    } catch (error) {
      if (error?.code !== 'ENOENT') console.warn(`[admin-audit] could not read the audit log: ${error?.code || 'read failed'}`);
      return [];
    }
    return text.split('\n').filter(Boolean).reverse().flatMap((line) => {
      try { return [JSON.parse(line)]; } catch { return []; }
    }).filter((entry) => !prefix || String(entry.event).startsWith(prefix)).slice(offset, offset + limit);
  }

  return { record, list, filePath };
}
