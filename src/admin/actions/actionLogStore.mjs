// src/admin/actions/actionLogStore.mjs
/**
 * The Action Log store: an in-memory ring of the newest records, persisted as
 * JSON lines in `.gev-cache/action-log.jsonl` (0600). Appends are buffered and
 * written once a second; the file rotates to `.1` at `GEV_ACTION_LOG_MAX_MB`
 * (default 10) and retention (`GEV_ACTION_LOG_RETENTION_DAYS`, default 14) is
 * applied on load and at rotation.
 *
 * `GEV_ACTION_LOG=off` disables recording; under `node --test`
 * (NODE_TEST_CONTEXT) the process-wide store is memory-only, so a unit test of
 * a producer can never write the owner's real log.
 *
 * Never throws to a caller: a failed write is reported once on the console.
 *
 * @module admin/actions/actionLogStore
 */

import fs from 'node:fs';
import path from 'node:path';
import { runtimeCacheDir } from '../../server/runtimeRoot.mjs';
import { RETENTION_DAYS, normalizeActionEvent, pruneActions, queryActions } from './actionLogCore.mjs';

export const RING_SIZE = 20_000;
export const DEFAULT_MAX_MB = 10;
const FLUSH_DELAY_MS = 1000;

/** `<cwd>/.gev-cache/action-log.jsonl`, resolved at call time. */
export function defaultActionLogPath({ cwd = process.cwd() } = {}) {
  return path.join(runtimeCacheDir({ cwd }), 'action-log.jsonl');
}

/** `GEV_ACTION_LOG_MAX_MB` → bytes; junk or ≤0 falls back to the default. */
export function maxActionLogBytes(env = process.env) {
  const mb = Number(env.GEV_ACTION_LOG_MAX_MB);
  return Math.round((Number.isFinite(mb) && mb > 0 ? mb : DEFAULT_MAX_MB) * 1024 * 1024);
}

/** `GEV_ACTION_LOG_RETENTION_DAYS`; junk or ≤0 falls back to 14. */
export function actionRetentionDays(env = process.env) {
  const days = Number(env.GEV_ACTION_LOG_RETENTION_DAYS);
  return Number.isFinite(days) && days > 0 ? days : RETENTION_DAYS;
}

/** @returns {'off'|'memory'|'file'} how the process-wide store should run. */
export function resolveActionLogMode(env = process.env) {
  if (/^(off|0|false|no)$/i.test(String(env.GEV_ACTION_LOG ?? '').trim())) return 'off';
  return env.NODE_TEST_CONTEXT ? 'memory' : 'file';
}

const unref = (fn, ms) => { const t = setTimeout(fn, ms); t?.unref?.(); return t; };

/**
 * @param {{filePath?: string, persist?: boolean, enabled?: boolean, now?: () => number, env?: object,
 *   setTimer?: (fn: Function, ms: number) => any, ringSize?: number}} [options]
 */
export function createActionLog({
  filePath = defaultActionLogPath(), persist = true, enabled = true, now = () => Date.now(), env = process.env,
  setTimer = unref, ringSize = RING_SIZE,
} = {}) {
  const rotatedPath = `${filePath}.1`;
  let buffer = [];
  let flushPending = false;
  let writeFailedReported = false;
  let fileBytes = 0;
  let counter = 0;
  let inflight = Promise.resolve();
  let records = persist && enabled ? load() : [];

  function parseLines(file) {
    let text;
    try { text = fs.readFileSync(file, 'utf8'); } catch (error) {
      if (error?.code !== 'ENOENT') console.warn(`[action-log] ${path.basename(file)} unreadable, skipping: ${error?.code || 'read failed'}`);
      return [];
    }
    return text.split('\n').filter(Boolean).flatMap((line) => {
      try {
        const r = JSON.parse(line);
        return r && typeof r.id === 'string' && Number.isFinite(r.at) ? [r] : [];
      } catch { return []; }
    });
  }

  function load() {
    try { fileBytes = fs.statSync(filePath).size; } catch { fileBytes = 0; }
    const all = [...parseLines(rotatedPath), ...parseLines(filePath)];
    return pruneActions(all, now(), actionRetentionDays(env)).slice(-ringSize);
  }

  async function rotate() {
    await fs.promises.rename(filePath, rotatedPath);
    fileBytes = 0;
    records = pruneActions(records, now(), actionRetentionDays(env));
  }

  async function writeBuffered(lines) {
    try {
      await fs.promises.mkdir(path.dirname(filePath), { recursive: true });
      const data = `${lines.join('\n')}\n`;
      await fs.promises.appendFile(filePath, data, { mode: 0o600 });
      fileBytes += Buffer.byteLength(data);
      if (fileBytes >= maxActionLogBytes(env)) await rotate();
      writeFailedReported = false;
    } catch (error) {
      if (writeFailedReported) return;
      writeFailedReported = true;
      console.warn(`[action-log] write failed: ${error?.code || error?.message || error}`);
    }
  }

  /** Write everything buffered now. Resolves when the write finished (never rejects). */
  function flushNow() {
    flushPending = false;
    if (!buffer.length) return inflight;
    const lines = buffer;
    buffer = [];
    inflight = inflight.then(() => writeBuffered(lines));
    return inflight;
  }

  function schedule() {
    if (flushPending) return;
    flushPending = true;
    setTimer(() => { void flushNow(); }, FLUSH_DELAY_MS);
  }

  /**
   * Validate, stamp and store one event.
   * @param {object} input
   * @param {{actor?: string|null, role?: string|null, client?: object}} [context]
   * @returns {boolean} whether it was accepted
   */
  function record(input, { actor = null, role = null, client } = {}) {
    if (!enabled) return false;
    try {
      const nowMs = now();
      counter += 1;
      const entry = normalizeActionEvent(input, { actor, role, client, nowMs, id: `${nowMs.toString(36)}-${counter.toString(36)}` });
      if (!entry) return false;
      records.push(entry);
      if (records.length > ringSize * 1.1) records = records.slice(-ringSize);
      if (persist) { buffer.push(JSON.stringify(entry)); schedule(); }
      return true;
    } catch (error) {
      console.warn(`[action-log] could not record an action: ${error?.message || error}`);
      return false;
    }
  }

  return {
    record,
    query: (filter) => ({ ...queryActions(records, filter), enabled }),
    flushNow,
    size: () => records.length,
    stats: () => ({ enabled, persist, entries: records.length, bytes: fileBytes, writeFailing: writeFailedReported, maxBytes: maxActionLogBytes(env) }),
    filePath,
  };
}

/** The process-wide store every producer shares (memoized on globalThis across Vite restarts). */
export function getActionLog() {
  if (!globalThis.__GEV_ACTION_LOG__) {
    const mode = resolveActionLogMode();
    globalThis.__GEV_ACTION_LOG__ = createActionLog({
      filePath: process.env.GEV_ACTION_LOG_PATH || defaultActionLogPath(), persist: mode === 'file', enabled: mode !== 'off',
    });
  }
  return globalThis.__GEV_ACTION_LOG__;
}

/**
 * Fire-and-forget for server producers (sign-in, sign-out, audit mirror). Never throws.
 * @param {object} event Same shape as a browser event.
 * @param {{actor?: string|null, role?: string|null}} [who]
 * @returns {boolean}
 */
export function recordServerAction(event, who) {
  try {
    return getActionLog().record(event, who);
  } catch (error) {
    console.warn(`[action-log] could not record ${event?.feature}.${event?.action}: ${error?.message || error}`);
    return false;
  }
}
