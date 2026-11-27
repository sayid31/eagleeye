// src/log/actionLog.js
/**
 * Browser side of the Action Log: one record per user/system action, queued
 * and posted in batches to `POST /api/actions` (`{events:[…]}`, reply
 * `{accepted, dropped}`). Events are never merged. Every event passes
 * `sanitizeAction` (the privacy allowlist) before it is queued.
 *
 * Never throws and never blocks the UI; a failed post is one console warning
 * (never the Server Log, to avoid a feedback loop). Does nothing until
 * `installActionLog` ran.
 *
 * @module log/actionLog
 */

import { newTabId, sanitizeAction } from './actionPolicy.js';
import { createPoseSettler } from './actionCameraPose.js';

export const ACTION_ENDPOINT = '/api/actions';
export const QUEUE_MAX = 200;
export const BATCH_EVENTS = 50;
/** Leaves room for the envelope under the server's 32 KB body limit. */
export const BATCH_BYTES = 32 * 1024 - 600;
export const FLUSH_DELAY_MS = 5000;
export const BUCKET_EVENTS = 30;
export const BUCKET_WINDOW_MS = 10_000;
const AGE_MAX_MS = 5 * 60_000;
const MAX_BATCHES_PER_FLUSH = 4;
const LETTERS = 'abcdefghijklmnopqrstuvwxyz';

const randomLetters = (n) => {
  const bytes = new Uint8Array(n);
  globalThis.crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => LETTERS[b % 26]).join('');
};
const letterCount = (n) => {
  let s = '';
  let v = n;
  do { s = LETTERS[v % 26] + s; v = Math.floor(v / 26); } while (v > 0);
  return s;
};
const errorText = (error) => (error === undefined || error === null ? undefined : String(error?.message ?? error));

/**
 * @param {{fetchImpl?: Function, now?: () => number, tab?: string, setTimer?: Function,
 *   clearTimer?: Function, client?: object}} [deps]
 */
export function createActionLog({
  fetchImpl, now = () => Date.now(), tab = newTabId(), client = {},
  setTimer = (fn, ms) => setTimeout(fn, ms), clearTimer = (id) => clearTimeout(id),
} = {}) {
  const queue = [];
  const buckets = new Map();
  const prefix = randomLetters(6);
  let counter = 0;
  let dropped = 0;
  let timer = null;
  let warned = false;
  let refused = false; // the server said 401/403: stop posting until reload
  let viewer = null;
  let lastNav = null;
  const recent = new Map();

  const recentId = (feature, graceMs = 1500) => {
    const r = recent.get(feature);
    return r && (r.end === null || now() - r.end <= graceMs) ? r.id : null;
  };

  // Letters only: ids must survive the allowlist's digit-run masking.
  const nextId = () => `${prefix}${letterCount(counter++)}`;

  function allow(feature) {
    if (feature === 'system') return true;
    const t = now();
    const b = buckets.get(feature) || { tokens: BUCKET_EVENTS, at: t };
    b.tokens = Math.min(BUCKET_EVENTS, b.tokens + ((t - b.at) / BUCKET_WINDOW_MS) * BUCKET_EVENTS);
    b.at = t;
    buckets.set(feature, b);
    if (b.tokens < 1) return false;
    b.tokens -= 1;
    return true;
  }

  function schedule(delay = FLUSH_DELAY_MS) {
    if (!timer) timer = setTimer(() => { timer = null; void flush(); }, delay);
  }

  function enqueue(raw, at) {
    if (refused) return;
    try {
      if (!allow(raw.feature)) { dropped += 1; return; }
      const event = sanitizeAction({ ...raw, tab });
      if (!event) return;
      if (queue.length >= QUEUE_MAX) { queue.shift(); dropped += 1; }
      queue.push({ event, at });
      schedule();
    } catch (error) {
      console.warn(`[action-log] dropped an event: ${error?.message || error}`);
    }
  }

  /** Record one finished action; returns its id. */
  function recordAction(feature, action, { args, result, outcome = 'ok', ms, origin, pose, cause, error, id = nextId() } = {}) {
    if (origin === undefined && cause === undefined) {
      // Choke-point callers do not know who asked: a voice tool running right now did.
      const voice = feature === 'voice' ? null : recentId('voice', 1500);
      origin = voice ? 'voice' : 'user';
      cause = voice ?? undefined;
    }
    recent.set(feature, { id, end: now() });
    enqueue({ id, feature, action, outcome, ms, origin, args, result, pose, cause, error: errorText(error) }, now());
    return id;
  }

  /**
   * Start an action whose outcome comes later (a flight, a geocode, a tool call).
   * With `awaitPose` the camera is watched from now on and the settled pose is
   * attached when the action ends.
   */
  function beginAction(feature, action, args, { origin, awaitPose = false, timeoutMs, cause } = {}) {
    const id = nextId();
    const t0 = now();
    if (awaitPose || feature === 'nav') lastNav = id;
    const open = { id, end: null };
    recent.set(feature, open);
    let settler = null;
    if (awaitPose && viewer?.camera) {
      try {
        settler = createPoseSettler({ camera: viewer.camera, ellipsoid: viewer.scene?.globe?.ellipsoid, setTimer, clearTimer });
      } catch {
        settler = null; // a camera that cannot be watched still gets its action recorded, without a pose
      }
    }
    let done = false;
    const finish = (outcome, result, error) => {
      if (done) return id;
      done = true;
      const ms = now() - t0;
      open.end = t0 + ms;
      const emit = (pose) => enqueue({ id, feature, action, outcome, ms, origin, args, result, pose, cause, error: errorText(error) }, t0 + ms);
      if (!settler) emit(undefined);
      else settler.settle({ timeoutMs }).then(emit, () => emit(undefined));
      return id;
    };
    return {
      id,
      end: (result, outcome = 'ok') => finish(outcome, result),
      fail: (error, result) => finish('fail', result, error),
      cancel: (reason) => finish('cancelled', undefined, reason),
    };
  }

  function post(events) {
    const doFetch = fetchImpl || (typeof fetch === 'function' ? fetch.bind(globalThis) : null);
    if (!doFetch || refused) return Promise.resolve(false);
    const fail = (error) => {
      if (!warned) { warned = true; console.warn(`[action-log] could not send action events: ${error?.message || error}`); }
      return false;
    };
    try {
      return Promise.resolve(doFetch(ACTION_ENDPOINT, {
        method: 'POST',
        keepalive: true,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ client, events }),
      })).then((response) => {
        if (response?.ok) return true;
        if (response?.status === 401 || response?.status === 403) {
          // A misconfigured origin or an expired login will not fix itself: stop instead of retrying forever.
          refused = true;
          queue.length = 0;
          dropped = 0;
          console.warn(`[action-log] the server refused action events (HTTP ${response.status}); recording is paused until reload`);
          return false;
        }
        return fail(new Error(`HTTP ${response?.status}`));
      }, fail);
    } catch (error) {
      return Promise.resolve(fail(error));
    }
  }

  /** Send everything queued (up to a few batches); the rest is rescheduled. */
  function flush() {
    if (timer) { clearTimer(timer); timer = null; }
    const sends = [];
    for (let i = 0; i < MAX_BATCHES_PER_FLUSH && (queue.length || dropped); i += 1) {
      if (dropped) {
        const event = sanitizeAction({ feature: 'system', action: 'actions_dropped', outcome: 'ok', origin: 'system', args: { count: dropped }, tab });
        queue.unshift({ event, at: now() });
        dropped = 0;
      }
      const events = [];
      let bytes = 0;
      while (queue.length && events.length < BATCH_EVENTS) {
        const { event, at } = queue[0];
        const wire = { ...event, ageMs: Math.min(AGE_MAX_MS, Math.max(0, now() - at)) };
        const size = JSON.stringify(wire).length + 1;
        if (size > BATCH_BYTES) { queue.shift(); dropped += 1; continue; }
        if (bytes + size > BATCH_BYTES) break;
        queue.shift();
        events.push(wire);
        bytes += size;
      }
      if (events.length) sends.push(post(events));
    }
    if (queue.length || dropped) schedule(1000);
    return Promise.all(sends).then((oks) => oks.every(Boolean));
  }

  return {
    tab, recordAction, beginAction, flush,
    pending: () => queue.length,
    attachViewer: (v) => { viewer = v; },
    lastNavigationActionId: () => lastNav,
    /** Id of a `feature` action still running or finished within `graceMs` (links effects to their cause). */
    recentActionId: recentId,
  };
}

let shared = null;
const NOOP_HANDLE = Object.freeze({ id: '', end: () => '', fail: () => '', cancel: () => '' });

/**
 * Start the Action Log for this page load. Later calls return the same log.
 * @param {{doc?: EventTarget, win?: EventTarget} & Parameters<typeof createActionLog>[0]} [options]
 */
export function installActionLog({ doc = globalThis.document, win = globalThis.window, ...deps } = {}) {
  if (shared) return shared;
  try {
    const log = createActionLog(deps);
    doc?.addEventListener?.('visibilitychange', () => { if (doc.visibilityState === 'hidden') void log.flush(); });
    win?.addEventListener?.('pagehide', () => { void log.flush(); });
    shared = log;
  } catch (error) {
    console.warn(`[action-log] could not start: ${error?.message || error}`);
  }
  return shared;
}

/** Test hook: forget the installed log. */
export function uninstallActionLog() { shared = null; }

/** Record a finished action from anywhere; a no-op (returns '') until installed. */
export function recordAction(feature, action, options) {
  try { return shared ? shared.recordAction(feature, action, options) : ''; } catch { return ''; }
}

/** Start an action that ends later; returns an inert handle until installed. */
export function beginAction(feature, action, args, options) {
  try { return shared ? shared.beginAction(feature, action, args, options) : NOOP_HANDLE; } catch { return NOOP_HANDLE; }
}

/** Give the log the viewer whose camera supplies poses. */
export function attachActionViewer(viewer) { shared?.attachViewer(viewer); }

/** Id of the most recent navigation action, or null. */
export function lastNavigationActionId() { return shared?.lastNavigationActionId() ?? null; }

/** Id of a `feature` action running now or finished within `graceMs`, or null. */
export function recentActionId(feature, graceMs) { return shared?.recentActionId(feature, graceMs) ?? null; }

/** The page load's 6-character tab id, or null before install. */
export function getActionTab() { return shared?.tab ?? null; }
