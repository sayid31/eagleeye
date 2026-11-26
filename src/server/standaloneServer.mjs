// src/server/standaloneServer.mjs
/**
 * The standalone (Bun single-file binary) server: the same server plugins
 * `vite.config.js` mounts, hosted on a plain `node:http` server instead of
 * Vite's, followed by the static `dist/` server.
 *
 * Mount order:
 *   securityHeaders → hostAllowlist → server plugins (login guard first) →
 *   staticAssetServer → the middleware host's 404 (the login guard's reply).
 *
 * The plugins get a Vite-shaped shim `{ middlewares, httpServer, config,
 * restart }` (plan/bun-binary-design.md fact 7). They are installed BEFORE
 * `listen`, because the login guard boots on the `'listening'` event.
 *
 * Must never import `vite` or `vite.config.js` (serverImportGraph.test.mjs).
 *
 * @module server/standaloneServer
 */

import http from 'node:http';

import { sendNotFound } from '../auth/authReplies.mjs';
import { softKeysRestart } from '../admin/keys/providerKeyStore.mjs';
import { getServerLog } from '../admin/log/serverLogStore.mjs';
import { securityHeaders, hostAllowlist } from './hostGuards.mjs';
import { createMiddlewareHost } from './middlewareHost.mjs';
import { createServerPlugins, installServerPlugins } from './serverPluginAssembly.mjs';
import { staticAssetServer } from './staticAssetServer.mjs';

/** How long `close()` waits for open connections before cutting them. */
export const CLOSE_GRACE_MS = 5000;

/**
 * Vite's `server.restart()` stand-in. Nothing restarts in the binary: admin
 * key saves already apply live to `process.env` (see `softKeysRestart`).
 * @returns {Promise<void>}
 */
async function softRestart() {
  softKeysRestart();
}

/** `host:port` as it goes in a URL (IPv6 literals bracketed). */
function urlHost(host, port) {
  const name = host.includes(':') && !host.startsWith('[') ? `[${host}]` : host;
  return `${name}:${port}`;
}

/** Resolve once `server` listens on `port`/`host`; reject with context on a listen error. */
function listen(server, port, host) {
  return new Promise((resolve, reject) => {
    const onError = (error) => {
      server.off('listening', onListening);
      reject(new Error(`Failed to listen on ${urlHost(host, port)}: ${error?.message ?? error}`, { cause: error }));
    };
    const onListening = () => {
      server.off('error', onError);
      resolve();
    };
    server.once('error', onError);
    server.once('listening', onListening);
    server.listen(port, host);
  });
}

/** Write the process-wide server log to disk now; a failure is reported, never thrown. */
function flushServerLog(serverLog) {
  try {
    serverLog?.flushNow?.();
  } catch (error) {
    console.warn(`[server] could not flush the server log on shutdown: ${error?.message ?? error}`);
  }
}

/**
 * Build a `close()` for `server`: stop accepting (which fires `'close'` for
 * the CCTV/AIS streams once connections end), flush the server log, cut any
 * connection still open after {@link CLOSE_GRACE_MS}, then resolve.
 * Idempotent: every call returns the same Promise.
 */
function closerFor(server, { graceMs, serverLog }) {
  let closing;
  return function close() {
    closing ??= new Promise((resolve) => {
      let timer;
      server.close((error) => {
        clearTimeout(timer);
        if (error && error.code !== 'ERR_SERVER_NOT_RUNNING') {
          console.warn(`[server] close reported: ${error.message}`);
        }
        resolve();
      });
      flushServerLog(serverLog);
      timer = setTimeout(() => {
        console.warn(`[server] connections still open after ${graceMs} ms; closing them`);
        server.closeAllConnections?.();
      }, graceMs);
      timer.unref?.();
    });
    return closing;
  };
}

/**
 * Start the standalone server.
 *
 * @param {object} options
 * @param {string} options.appRoot App root (`.env`, `.gev-data/`, `.gev-cache/`, `logs/`); the process should already run there.
 * @param {number} [options.port=4173] TCP port; 0 picks a free one.
 * @param {string} [options.host='127.0.0.1'] Bind host; `0.0.0.0` / `::` accept any `Host` header.
 * @param {Record<string, string|undefined>} [options.env=process.env] Live env the guards, plugins and html read.
 * @param {import('../config/bootProvenance.mjs').BootProvenance} options.provenance From `captureBootProvenance`.
 * @param {{ get: Function }} options.assetSource `embeddedAssetSource()` or `diskAssetSource(dir)`.
 * @param {string|undefined} [options.appVersion] Shown on System Health.
 * @param {number} [options.closeGraceMs] Override {@link CLOSE_GRACE_MS} (tests).
 * @param {{ flushNow?: () => void }} [options.serverLog] Server log flushed on close (defaults to the process-wide one).
 * @returns {Promise<{ server: import('node:http').Server, url: string, close: () => Promise<void> }>}
 */
export async function startStandaloneServer({
  appRoot, port = 4173, host = '127.0.0.1', env = process.env, provenance, assetSource, appVersion,
  closeGraceMs = CLOSE_GRACE_MS, serverLog,
} = {}) {
  if (typeof appRoot !== 'string' || appRoot === '') throw new TypeError('startStandaloneServer: appRoot is required');
  if (!assetSource || typeof assetSource.get !== 'function') throw new TypeError('startStandaloneServer: assetSource.get is required');

  const mw = createMiddlewareHost({ onNotFound: (_req, res) => sendNotFound(res) });
  const server = http.createServer((req, res) => mw.handle(req, res));
  const shim = {
    middlewares: mw,
    httpServer: server,
    config: { root: appRoot, server: { port }, preview: { port } },
    restart: softRestart,
  };

  mw.use(securityHeaders());
  mw.use(hostAllowlist({ host, env }));
  try {
    await installServerPlugins(shim, createServerPlugins({
      rootDir: appRoot,
      appVersion,
      provenance,
      env,
      includeAdminKeys: env.GEV_ADMIN_KEYS !== '0',
      adminKeysRestart: softKeysRestart,
    }));
    mw.use(staticAssetServer({ source: assetSource, env }));
    await listen(server, port, host);
  } catch (error) {
    // Plugins may already hold streams/timers that stop on 'close'; a server that never listened does not emit it.
    server.emit('close');
    throw new Error(`Failed to start the standalone server: ${error?.message ?? error}`, { cause: error });
  }

  const address = server.address();
  const boundPort = typeof address === 'object' && address ? address.port : port;
  return {
    server,
    url: `http://${urlHost(host, boundPort)}`,
    close: closerFor(server, { graceMs: closeGraceMs, serverLog: serverLog ?? getServerLog() }),
  };
}
