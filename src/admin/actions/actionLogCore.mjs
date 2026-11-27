// src/admin/actions/actionLogCore.mjs
/**
 * Action Log model (server side): turns a browser or server event into one
 * stored record, filters and pages records, and applies retention.
 *
 * Privacy lives in `sanitizeAction` (src/log/actionPolicy.js, shared with the
 * browser); this module adds what only the server may decide: the actor and
 * role always come from the login guard, never from the client, and `at` is
 * the receive time minus a clamped client-reported age.
 *
 * Pure — no fs, no network, no DOM.
 *
 * @module admin/actions/actionLogCore
 */

import { redactText } from '../log/serverLogCore.mjs';
import { FEATURES, ORIGINS, OUTCOMES, sanitizeAction } from '../../log/actionPolicy.js';

export const RETENTION_DAYS = 14;
/** Largest `ageMs` a client may claim (how long an event may wait in its queue). */
export const MAX_AGE_MS = 5 * 60_000;
export const PAGE_MAX = 200;
const DAY_MS = 86_400_000;
const CLIENT_VALUE_MAX = 40;
const CLIENT_KEYS = ['version', 'browser'];

function cleanClient(client) {
  if (!client || typeof client !== 'object' || Array.isArray(client)) return undefined;
  const out = {};
  for (const key of CLIENT_KEYS) {
    const raw = client[key];
    if (typeof raw === 'string' && raw.trim()) out[key] = redactText(raw, CLIENT_VALUE_MAX);
  }
  return Object.keys(out).length ? out : undefined;
}

/**
 * Validate one event and stamp it. `null` for anything malformed.
 * @param {object} input Event as the browser (or a server producer) sent it.
 * @param {{actor?: string|null, role?: string|null, client?: object, nowMs: number, id?: string}} context
 *   `actor`/`role` come from `req.gevActor` (or the producer); a client-sent actor is ignored.
 * @returns {object|null}
 */
export function normalizeActionEvent(input, { actor = null, role = null, client, nowMs, id } = {}) {
  const clean = sanitizeAction(input);
  if (!clean) return null;
  const ageMs = Math.min(clean.ageMs ?? 0, MAX_AGE_MS);
  const record = {
    id: clean.id ?? id ?? nowMs.toString(36),
    at: nowMs - ageMs,
    ...(clean.ageMs !== undefined ? { ageMs } : {}),
    actor: actor ? String(actor) : null,
    role: role ? String(role) : null,
    ...(clean.tab ? { tab: clean.tab } : {}),
    feature: clean.feature,
    action: clean.action,
    origin: clean.origin,
    outcome: clean.outcome,
    ...(clean.ms !== undefined ? { ms: clean.ms } : {}),
    args: clean.args,
    result: clean.result,
    ...(clean.pose ? { pose: clean.pose } : {}),
    ...(clean.error ? { error: clean.error } : {}),
    ...(clean.cause ? { cause: clean.cause } : {}),
  };
  const info = cleanClient(client);
  if (info) record.client = info;
  return record;
}

/** Drop records older than the retention window. */
export function pruneActions(records, nowMs, retentionDays = RETENTION_DAYS) {
  const cutoff = nowMs - retentionDays * DAY_MS;
  return records.filter((r) => r.at >= cutoff);
}

const searchText = (r) => `${r.id} ${r.cause ?? ''} ${r.feature}.${r.action} ${JSON.stringify(r.args)} ${JSON.stringify(r.result)} ${r.error ?? ''}`.toLowerCase();

/**
 * Newest-first page. `records` is in insertion order (oldest first).
 * @param {Array<object>} records
 * @param {{feature?: string, action?: string, actor?: string, outcome?: string, origin?: string, tab?: string,
 *   from?: number, to?: number, q?: string, limit?: number, offset?: number}} [filter]
 */
export function queryActions(records, { feature, action, actor, outcome, origin, tab, from, to, q, limit = 100, offset = 0 } = {}) {
  const needle = String(q ?? '').trim().toLowerCase();
  const matches = [];
  for (let i = records.length - 1; i >= 0; i -= 1) {
    const r = records[i];
    if (feature && r.feature !== feature) continue;
    if (action && r.action !== action && `${r.feature}.${r.action}` !== action) continue;
    if (actor && r.actor !== actor) continue;
    if (outcome && r.outcome !== outcome) continue;
    if (origin && r.origin !== origin) continue;
    if (tab && r.tab !== tab) continue;
    if (Number.isFinite(from) && r.at < from) continue;
    if (Number.isFinite(to) && r.at > to) continue;
    if (needle && !searchText(r).includes(needle)) continue;
    matches.push(r);
  }
  const start = Math.max(0, Math.floor(offset) || 0);
  const size = Math.min(Math.max(1, Math.floor(limit) || 100), PAGE_MAX);
  const page = matches.slice(start, start + size);
  return { entries: page, total: matches.length, offset: start, limit: size, nextOffset: start + page.length < matches.length ? start + page.length : null };
}

export { FEATURES, ORIGINS, OUTCOMES };
