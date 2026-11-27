// src/log/actionListeners.js
/**
 * Action Log listeners: turn the app's own events into Action Log records —
 * layer toggles (with origin), style and map-stack changes, tracking,
 * selection, share restore — and run the camera-inverted regression alarm.
 * Method wrappers live in actionFacadeHooks.js; `installActionLogging` is the
 * ONE call main.js makes and installs both.
 *
 * Everything is observe-only: a listener failure is swallowed (one console
 * warning) and never reaches the code that raised the event.
 *
 * @module log/actionListeners
 */

import * as actionLog from './actionLog.js';
import { isInvertedPose, readCameraPose } from './actionCameraPose.js';
import { logClientEvent } from './clientLog.js';
import { installFacadeHooks } from './actionFacadeHooks.js';

const TRACK_LAYERS = Object.freeze(['flights', 'military', 'satellites', 'ais-live-vessels', 'rocket-launches']);
const ORIGIN_MAP = Object.freeze({ user: 'user', voice: 'voice', tool: 'tool', 'context-restore': 'context-restore', 'share-restore': 'share-restore' });

/** Manager origin → Action Log origin (`programmatic` and unknown values are `system`). */
export function layerOrigin(origin) {
  return ORIGIN_MAP[origin] ?? 'system';
}

/** The tracking layer that currently owns a tracked subject, or undefined. */
export function trackedLayerId(dataManager) {
  for (const id of TRACK_LAYERS) {
    try { if (dataManager?.getTrackedInfo?.(id)) return id; } catch { /* a layer without tracking state is skipped */ }
  }
  return undefined;
}

/**
 * Install every listener.
 * @param {object} deps
 * @param {object} deps.viewer Cesium viewer.
 * @param {object} deps.dataManager DataLayerManager.
 * @param {object} [deps.styleManager]
 * @param {object} [deps.sceneDirector]
 * @param {EventTarget} [deps.win]
 * @param {Document} [deps.doc]
 * @param {typeof actionLog} [deps.actions] Action Log API (injectable for tests).
 * @param {(event: object) => void} [deps.log] Server Log sink (`logClientEvent`).
 * @returns {() => void} Removes every listener and wrapper.
 */
export function installActionLogging({
  viewer, dataManager, styleManager, sceneDirector,
  win = globalThis.window, doc = globalThis.document, actions = actionLog, log = logClientEvent,
} = {}) {
  const undo = [];
  try {
    actions.attachActionViewer(viewer);
    const guard = (name, fn) => (...args) => {
      try { fn(...args); } catch (error) { console.warn(`[action-log] ${name} listener failed: ${error?.message || error}`); }
    };
    /** Effects of a voice tool carry its id as `cause`, and read as voice. */
    const causeOf = () => {
      const voice = actions.recentActionId('voice');
      return voice ? { origin: 'voice', cause: voice } : { origin: 'user' };
    };
    const listen = (target, type, fn) => {
      if (!target?.addEventListener) return;
      const handler = guard(type, fn);
      target.addEventListener(type, handler);
      undo.push(() => target.removeEventListener(type, handler));
    };

    const unsubscribe = dataManager?.subscribe?.(guard('layer', (change) => recordLayerChange(actions, change)));
    if (unsubscribe) undo.push(unsubscribe);

    let lastStyle = styleManager?.activeStyle;
    listen(win, 'gev:style-change', (event) => {
      const style = event.detail?.style;
      actions.recordAction('style', 'change', { args: { style, from: lastStyle }, ...causeOf() });
      lastStyle = style;
    });

    let lastStack = null;
    listen(win, 'gev:map-stack-changed', (event) => {
      const state = event.detail || {};
      if (state.status === 'switching' || (state.status === 'ready' && state.activeId === lastStack)) return;
      const failed = state.status === 'error';
      actions.recordAction('mapstack', 'change', {
        args: { stack: state.activeId, from: lastStack ?? undefined },
        outcome: failed ? 'fail' : 'ok',
        error: failed ? state.lastError : undefined,
        ...causeOf(),
      });
      if (!failed) lastStack = state.activeId;
    });

    listen(win, 'gev:entity-selected', (event) => {
      const { layerId, kind, id } = event.detail || {};
      actions.recordAction('select', 'entity', { args: { layerId, kind, entityId: id }, ...causeOf() });
    });

    listen(win, 'gev:initial-share-restore-settled', (event) => {
      const { status, share, layers } = event.detail || {};
      if (status === 'destroyed') return;
      actions.recordAction('share', 'restore', {
        origin: 'share-restore',
        outcome: status === 'failed' ? 'fail' : 'ok',
        error: status === 'failed' ? event.detail.error : undefined,
        result: { layerCount: Array.isArray(layers) ? layers.length : 0, camera: share?.camera === 'applied' },
      });
    });

    // Cockpit takes the entity off `viewer.trackedEntity`, so it is its own start/stop pair.
    listen(win, 'gev:cockpit-mode-changed', (event) => {
      const { active, subjectId, layerId } = event.detail || {};
      if (active) actions.recordAction('track', 'start', { args: { layerId, entityId: subjectId || undefined }, ...causeOf() });
      else actions.recordAction('track', 'stop', { result: { reason: 'cockpit_exit' }, ...causeOf() });
    });

    let trackedLayer;
    const onTracked = guard('track', () => {
      const entity = viewer.trackedEntity;
      if (entity) {
        trackedLayer = trackedLayerId(dataManager);
        actions.recordAction('track', 'start', { args: { layerId: trackedLayer, entityId: typeof entity.id === 'string' ? entity.id : undefined }, ...causeOf() });
      } else {
        actions.recordAction('track', 'stop', { args: { layerId: trackedLayer }, result: { reason: 'untracked' }, ...causeOf() });
        trackedLayer = undefined;
      }
    });
    const offTracked = viewer?.trackedEntityChanged?.addEventListener?.(onTracked);
    if (offTracked) undo.push(offTracked);

    const offInverted = installInvertedDetector({ viewer, actions, log });
    if (offInverted) undo.push(offInverted);

    undo.push(installFacadeHooks({ styleManager, sceneDirector, actions, doc }));
  } catch (error) {
    console.warn(`[action-log] could not install listeners: ${error?.message || error}`);
  }
  return () => { for (const fn of undo.splice(0)) { try { fn(); } catch { /* best-effort teardown */ } } };
}

/** One manager change → layer.on/off/failed/cancelled/blocked, or nothing. */
function recordLayerChange(actions, change) {
  const { type, layerId } = change || {};
  if (!layerId) return;
  const origin = layerOrigin(change.origin);
  const base = { args: { layerId }, origin, ...(origin === 'voice' ? { cause: actions.recentActionId('voice') ?? undefined } : {}) };
  if (type === 'visibility') {
    actions.recordAction('layer', change.enabled ? 'on' : 'off', base);
  } else if (type === 'visibility-failed') {
    actions.recordAction('layer', 'failed', { ...base, outcome: 'fail', result: { reason: change.phase || 'enable' }, error: change.error });
  } else if (type === 'visibility-cancelled') {
    actions.recordAction('layer', 'cancelled', { ...base, outcome: 'cancelled', result: { reason: typeof change.reason === 'string' ? change.reason : undefined } });
  } else if (type === 'visibility-blocked') {
    actions.recordAction('layer', 'blocked', { ...base, outcome: 'fail', result: { reason: typeof change.reason === 'string' ? change.reason : undefined } });
  }
}

/**
 * Regression alarm: the first time the camera comes to rest upside down, record
 * `camera.inverted` (with the pose and the last navigation action as cause) and
 * send one `map.camera_inverted` warning to the Server Log.
 */
function installInvertedDetector({ viewer, actions, log }) {
  const camera = viewer?.camera;
  if (!camera?.moveEnd?.addEventListener) return null;
  let fired = false;
  return camera.moveEnd.addEventListener(() => {
    if (fired) return;
    try {
      const pose = readCameraPose(camera, viewer.scene?.globe?.ellipsoid);
      if (!isInvertedPose(pose)) return;
      fired = true;
      const cause = actions.lastNavigationActionId() ?? undefined;
      actions.recordAction('camera', 'inverted', { outcome: 'fail', origin: 'system', pose: { ...pose, settled: true }, cause, args: { cause } });
      log({ level: 'warn', source: 'map', code: 'map.camera_inverted', message: 'The camera came to rest upside down.', detail: { upDot: pose.upDot, roll: pose.roll } });
    } catch (error) {
      console.warn(`[action-log] inverted detector failed: ${error?.message || error}`);
    }
  });
}
