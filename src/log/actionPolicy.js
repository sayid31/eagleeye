// src/log/actionPolicy.js
/**
 * Action Log contract: the features, outcomes and origins, the per-action
 * privacy allowlist (actionPolicyTable.js) and `sanitizeAction`, which every
 * event passes through in the browser AND again on the server.
 *
 * Event shape in: `{feature, action, outcome, origin?, ms?, args?, result?, pose?,
 * error?, cause?, id?, ageMs?, tab?}`. `action` is the short name (`on`) or the
 * full code (`layer.on`); the record code is always `<feature>.<action>`.
 *
 * Pure — relative imports only, no DOM, no fs; importable by browser and Node.
 *
 * @module log/actionPolicy
 */

import { redactText } from '../admin/log/serverLogCore.mjs';
import { ACTION_TABLE } from './actionPolicyTable.js';

export const FEATURES = Object.freeze(['voice', 'nav', 'layer', 'style', 'mapstack', 'camera', 'track', 'select', 'share', 'scene', 'cctv', 'ui', 'auth', 'admin', 'system']);
export const OUTCOMES = Object.freeze(['ok', 'fail', 'cancelled']);
export const ORIGINS = Object.freeze(['user', 'voice', 'tool', 'system', 'context-restore', 'share-restore', 'scene', 'api']);
export { ACTION_TABLE };

export const ID_MAX = 40;
export const TEXT_MAX = 80;
const ERROR_MAX = 120;
const NAME = /^[a-z][a-z0-9_]{0,47}$/;
const KEY = /^[A-Za-z][A-Za-z0-9]{0,31}$/;
const TAB = /^[0-9A-Za-z]{6}$/;
const BASE62 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';

/** Keys that are never recorded under any name, even if a table lists them by mistake. */
export const FORBIDDEN_KEY = /email|password|token|secret|session|transcript|question|prompt|label|title/i;
/**
 * The one exception: `result.label` of nav.* and of voice location results is a
 * geocoded PLACE name (not user-authored text), allowed per the design.
 */
export function isLabelAllowed(code, section) {
  return section === 'result' && (code.startsWith('nav.') || ACTION_TABLE[code]?.result?.label !== undefined && code.startsWith('voice.'));
}

const POSE_NUMBERS = ['lat', 'lon', 'h', 'heading', 'pitch', 'roll', 'upDot'];

/** Runs of 3+ digits become `#` (street numbers like "31" survive; postcodes do not). */
export function maskDigits(text) {
  return text.replace(/\d{3,}/g, '#');
}

const finite = (v) => typeof v === 'number' && Number.isFinite(v);

function cleanValue(spec, raw) {
  switch (spec.t) {
    case 'enum': return typeof raw === 'string' && spec.v.includes(raw) ? raw : undefined;
    case 'num': return finite(raw) ? raw : undefined;
    case 'bool': return typeof raw === 'boolean' ? raw : undefined;
    case 'id': {
      if (typeof raw !== 'string' || !raw.trim()) return undefined;
      return maskDigits(redactText(raw, ID_MAX + 1)).slice(0, ID_MAX);
    }
    case 'text': {
      if (typeof raw !== 'string' || !raw.trim()) return undefined;
      return maskDigits(redactText(raw, TEXT_MAX));
    }
    default: return undefined;
  }
}

function cleanSection(code, section, input) {
  const allow = ACTION_TABLE[code]?.[section];
  const out = {};
  if (!allow || !input || typeof input !== 'object' || Array.isArray(input)) return out;
  for (const [key, spec] of Object.entries(allow)) {
    if (!KEY.test(key) || !Object.hasOwn(input, key)) continue;
    if (FORBIDDEN_KEY.test(key) && !(key === 'label' && isLabelAllowed(code, section))) continue;
    const value = cleanValue(spec, input[key]);
    if (value !== undefined) out[key] = value;
  }
  return out;
}

/** Validate a pose object; invalid numbers drop the key, no usable key drops the pose. */
export function sanitizePose(pose) {
  if (!pose || typeof pose !== 'object' || Array.isArray(pose)) return undefined;
  const out = {};
  for (const key of POSE_NUMBERS) if (finite(pose[key])) out[key] = pose[key];
  if (typeof pose.settled === 'boolean') out.settled = pose.settled;
  return Object.keys(out).length ? out : undefined;
}

/**
 * Clean an Action Log event; `null` when the feature, action name or outcome is invalid.
 * Unknown (well-formed) actions are kept with empty `args`/`result`.
 * @param {object} event
 * @returns {object|null}
 */
export function sanitizeAction(event) {
  if (!event || typeof event !== 'object' || Array.isArray(event)) return null;
  const { feature, outcome } = event;
  if (!FEATURES.includes(feature) || !OUTCOMES.includes(outcome)) return null;
  const name = typeof event.action === 'string' && event.action.startsWith(`${feature}.`) ? event.action.slice(feature.length + 1) : event.action;
  if (typeof name !== 'string' || !NAME.test(name)) return null;
  const code = `${feature}.${name}`;
  const out = {
    feature,
    action: name,
    origin: ORIGINS.includes(event.origin) ? event.origin : 'system',
    outcome,
    args: cleanSection(code, 'args', event.args),
    result: cleanSection(code, 'result', event.result),
  };
  if (finite(event.ms) && event.ms >= 0) out.ms = Math.round(event.ms);
  if (finite(event.ageMs) && event.ageMs >= 0) out.ageMs = Math.round(event.ageMs);
  const pose = sanitizePose(event.pose);
  if (pose) out.pose = pose;
  if (typeof event.error === 'string' && event.error.trim()) out.error = maskDigits(redactText(event.error, ERROR_MAX));
  for (const key of ['id', 'cause']) {
    const value = cleanValue({ t: 'id' }, event[key]);
    if (value) out[key] = value;
  }
  if (typeof event.tab === 'string' && TAB.test(event.tab)) out.tab = event.tab;
  return out;
}

/** Random 6-character base62 id for one page load (not derived from any cookie or session). */
export function newTabId() {
  const bytes = new Uint8Array(6);
  globalThis.crypto.getRandomValues(bytes);
  // 256 % 62 !== 0: a slight modulo bias on a non-secret display id is acceptable.
  return Array.from(bytes, (b) => BASE62[b % 62]).join('');
}
