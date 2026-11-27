// src/admin/actions/actionLogRoutes.mjs
/**
 * Action Log HTTP surface:
 *
 *  - POST /api/actions — the browser's batched events (same-origin JSON,
 *    body ≤32 KB, ≤50 events, signed-in actor required). The actor and role
 *    are set from `req.gevActor`; anything the client claims is ignored.
 *    Rate limit: 600 events/min per actor and 3000/min overall → 429.
 *  - GET /api/admin/actions?feature&action&actor&outcome&origin&tab&from&to&q&offset&limit
 *    — newest first, super_admin only.
 *
 * @module admin/actions/actionLogRoutes
 */

import { requireActor } from '../../auth/requireActor.mjs';
import { registerApiRoute } from '../../auth/apiRouteRegistry.mjs';
import { isSameOriginJson } from '../../server/sameOrigin.mjs';
import { createEventBudget } from '../log/serverLogRoutes.mjs';
import { FEATURES, ORIGINS, OUTCOMES, PAGE_MAX } from './actionLogCore.mjs';

const MAX_BODY_BYTES = 32 * 1024;
export const MAX_EVENTS_PER_POST = 50;
export const EVENTS_PER_ACTOR_PER_MINUTE = 600;
export const EVENTS_GLOBAL_PER_MINUTE = 3000;
const ACTOR_SWEEP_SIZE = 500;
const CODE = /^[a-z][a-z0-9_.]{0,96}$/;
const TAB = /^[0-9A-Za-z]{6}$/;

function sendJson(res, status, payload) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(payload));
}

/** One budget per actor plus a global one; `take` returns how many of `wanted` may pass. */
export function createActionBudgets({ perActor = EVENTS_PER_ACTOR_PER_MINUTE, global = EVENTS_GLOBAL_PER_MINUTE, now = () => Date.now() } = {}) {
  const globalBudget = createEventBudget(global, now);
  const actors = new Map();
  return {
    take(actorId, wanted) {
      if (actors.size > ACTOR_SWEEP_SIZE) actors.clear();
      if (!actors.has(actorId)) actors.set(actorId, createEventBudget(perActor, now));
      const allowed = actors.get(actorId)(wanted);
      return globalBudget(allowed);
    },
  };
}

const asTime = (value) => {
  if (value === null || value === '') return undefined;
  const n = Number(value);
  if (Number.isFinite(n)) return n;
  const t = Date.parse(value);
  return Number.isFinite(t) ? t : undefined;
};

/** `?feature=…` etc. → a validated filter for `queryActions`. */
export function parseActionQuery(url) {
  const params = new URLSearchParams(String(url ?? '').split('?')[1] ?? '');
  const pick = (name, list) => (list.includes(params.get(name)) ? params.get(name) : undefined);
  const limit = Number(params.get('limit'));
  const offset = Number(params.get('offset'));
  const action = params.get('action') ?? '';
  const tab = params.get('tab') ?? '';
  return {
    feature: pick('feature', FEATURES),
    action: CODE.test(action) ? action : undefined,
    actor: (params.get('actor') ?? '').slice(0, 64) || undefined,
    outcome: pick('outcome', OUTCOMES),
    origin: pick('origin', ORIGINS),
    tab: TAB.test(tab) ? tab : undefined,
    from: asTime(params.get('from')),
    to: asTime(params.get('to')),
    q: (params.get('q') ?? '').slice(0, 100),
    limit: Number.isInteger(limit) && limit > 0 ? Math.min(limit, PAGE_MAX) : 100,
    offset: Number.isInteger(offset) && offset > 0 ? offset : 0,
  };
}

/**
 * @param {import('connect').Server} middlewares
 * @param {object} deps
 * @param {ReturnType<import('./actionLogStore.mjs').createActionLog>} deps.log
 * @param {(req: any, maxBytes?: number) => Promise<string>} deps.readRequestBody
 * @param {(req: any) => {ok: boolean, status?: number, error?: string}} [deps.guard] Super-admin check for GET.
 * @param {{take: (actorId: string, wanted: number) => number}} [deps.budgets]
 */
export function installActionLogRoutes(middlewares, {
  log, readRequestBody, guard = (req) => requireActor(req, 'super'), budgets = createActionBudgets(),
}) {
  registerApiRoute(middlewares, '/api/actions', 'open', async (req, res) => {
    if (req.method !== 'POST') return sendJson(res, 405, { error: 'Method not allowed' });
    if (!isSameOriginJson(req)) return sendJson(res, 403, { error: 'Origin not allowed' });
    const actor = req.gevActor;
    if (!actor?.user?.id) return sendJson(res, 401, { error: 'Login required' });
    let body;
    try {
      body = JSON.parse(await readRequestBody(req, MAX_BODY_BYTES));
    } catch {
      return sendJson(res, 400, { error: 'Body is not valid JSON or is too large' });
    }
    if (!Array.isArray(body?.events)) return sendJson(res, 400, { error: 'events must be an array' });
    const total = body.events.length;
    const events = body.events.slice(0, MAX_EVENTS_PER_POST);
    const granted = budgets.take(String(actor.user.id), events.length);
    const who = { actor: String(actor.user.id), role: actor.role, client: body.client };
    let accepted = 0;
    for (const event of events.slice(0, granted)) if (log.record(event, who)) accepted += 1;
    return sendJson(res, granted < events.length ? 429 : 200, { accepted, dropped: total - accepted });
  });

  registerApiRoute(middlewares, '/api/admin/actions', 'super', (req, res) => {
    const admitted = guard(req);
    if (!admitted.ok) return sendJson(res, admitted.status, { error: admitted.error });
    if (req.method !== 'GET') return sendJson(res, 405, { error: 'Method not allowed' });
    return sendJson(res, 200, { ...log.query(parseActionQuery(req.url)), features: FEATURES, outcomes: OUTCOMES, origins: ORIGINS });
  });
}
