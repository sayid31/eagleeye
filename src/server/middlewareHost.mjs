// src/server/middlewareHost.mjs
/**
 * A Connect-compatible middleware host for the standalone (binary) server.
 * The server plugins mount on `server.middlewares.use(...)` exactly as they do
 * on Vite's bundled Connect, so this keeps Connect's semantics:
 *
 * - `use(fn)` / `use(route, fn)`; a trailing `/` on the route is dropped, `/`
 *   matches everything, and a sub-app (anything with `handle`) mounts too.
 * - Routes match the pathname case-insensitively at a `/`, `.` or end boundary
 *   (`/api/foo` never serves `/api/foobar`).
 * - A matched handler sees `req.url` with the route stripped (always starting
 *   with `/`), restored before the next layer; `req.originalUrl` is set once.
 * - 4-argument handlers run only after `next(err)`; others skip while it is pending.
 *
 * Deliberate additions over Connect: a rejected promise from a handler is
 * routed as `next(err)` (Connect leaves it unhandled), a second `next()` from
 * the same layer is ignored, and the end of the stack calls `onNotFound` (the
 * login guard's plain 404) or a generic 500 that never carries the error text.
 *
 * @module server/middlewareHost
 */

import { sendNotFound } from '../auth/authReplies.mjs';

/** Protocol + host of an absolute-form request URL (`http://h/p`), else ''. */
function protohostOf(url) {
  if (url.length === 0 || url[0] === '/') return '';
  const fqdn = url.indexOf('://');
  if (fqdn === -1 || url.lastIndexOf('?', fqdn) !== -1) return '';
  const slash = url.indexOf('/', fqdn + 3);
  return slash === -1 ? url : url.slice(0, slash);
}

/** Pathname of a request URL (query and fragment dropped), as Connect's parseurl sees it. */
function pathnameOf(url, protohost) {
  const rest = url.slice(protohost.length);
  const cut = rest.search(/[?#]/);
  const path = cut === -1 ? rest : rest.slice(0, cut);
  return path || '/';
}

function routeMatches(pathname, route) {
  if (pathname.slice(0, route.length).toLowerCase() !== route.toLowerCase()) return false;
  const boundary = pathname.length > route.length && pathname[route.length];
  return !boundary || boundary === '/' || boundary === '.';
}

/** Path-only request context for logs (no query, headers or body). */
function describe(req, route) {
  const url = String(req.originalUrl ?? req.url ?? '');
  return `${req.method ?? '?'} ${pathnameOf(url, protohostOf(url))} (route ${route || '/'})`;
}

/** Answer an unhandled error: generic 500, or cut a response that already started. */
function sendServerError(res) {
  if (res.writableEnded) return;
  if (res.headersSent) { res.destroy(); return; }
  res.statusCode = 500;
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end('Internal server error');
}

/**
 * Create a Connect-compatible host.
 * @param {{ onNotFound?: (req: import('node:http').IncomingMessage, res: import('node:http').ServerResponse) => void }} [options]
 *   Called when no handler ended the response. Defaults to the login guard's `sendNotFound`.
 * @returns {{ use: (route: string | Function, fn?: Function) => object, handle: (req: any, res: any, out?: Function) => void }}
 */
export function createMiddlewareHost({ onNotFound = (_req, res) => sendNotFound(res) } = {}) {
  const stack = [];

  const host = {
    use(route, fn) {
      let handle = fn;
      let path = route;
      if (typeof route !== 'string') { handle = route; path = '/'; }
      if (handle && typeof handle.handle === 'function') {
        const app = handle;
        handle = (req, res, next) => app.handle(req, res, next);
      }
      if (typeof handle !== 'function') throw new TypeError(`middlewareHost.use: handler for ${path} is not a function`);
      if (path.endsWith('/')) path = path.slice(0, -1);
      stack.push({ route: path, handle });
      return host;
    },

    handle(req, res, out) {
      let index = 0;
      let removed = '';
      let slashAdded = false;
      let failedRoute = '';
      const protohost = protohostOf(req.url ?? '');
      req.originalUrl = req.originalUrl || req.url;

      const finish = (err) => {
        if (out) { out(err); return; }
        if (err) {
          console.error(`[server] unhandled error on ${describe(req, failedRoute)}:`, err?.stack ?? String(err));
          sendServerError(res);
          return;
        }
        if (!res.headersSent && !res.writableEnded) onNotFound(req, res);
      };

      const next = (err) => {
        if (slashAdded) { req.url = req.url.slice(1); slashAdded = false; }
        if (removed) { req.url = protohost + removed + req.url.slice(protohost.length); removed = ''; }
        for (;;) {
          const layer = stack[index++];
          if (!layer) { finish(err); return; }
          if (!routeMatches(pathnameOf(req.url, protohost), layer.route)) continue;
          const isErrorHandler = layer.handle.length === 4;
          if (Boolean(err) !== isErrorHandler) continue;
          if (layer.route) {
            removed = layer.route;
            req.url = protohost + req.url.slice(protohost.length + removed.length);
            if (!protohost && req.url[0] !== '/') { req.url = `/${req.url}`; slashAdded = true; }
          }
          run(layer, err);
          return;
        }
      };

      const run = (layer, err) => {
        let advanced = false;
        const step = (stepErr) => {
          if (advanced) {
            if (stepErr) console.error(`[server] error after next() on ${describe(req, layer.route)}:`, stepErr?.stack ?? String(stepErr));
            return;
          }
          advanced = true;
          if (stepErr && !err) failedRoute = layer.route;
          next(stepErr);
        };
        try {
          const result = err ? layer.handle(err, req, res, step) : layer.handle(req, res, step);
          if (result && typeof result.then === 'function') {
            result.then(undefined, (reason) => step(reason ?? new Error(`handler for ${layer.route || '/'} rejected without a reason`)));
          }
        } catch (thrown) {
          step(thrown ?? new Error(`handler for ${layer.route || '/'} threw without a value`));
        }
      };

      next();
    },
  };
  return host;
}
