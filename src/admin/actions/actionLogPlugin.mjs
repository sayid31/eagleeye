// src/admin/actions/actionLogPlugin.mjs
/**
 * Server plugin that mounts the Action Log routes in dev and preview (and in
 * the standalone binary through serverPluginAssembly). Register it after the
 * login guard. `recordServerAction` is re-exported for server producers.
 *
 * @module admin/actions/actionLogPlugin
 */

import { readRequestBodyCapped } from '../../server/proxyInfra.mjs';
import { installActionLogRoutes } from './actionLogRoutes.mjs';
import { getActionLog, recordServerAction } from './actionLogStore.mjs';

export { recordServerAction };

/** @returns {import('vite').Plugin} */
export function actionLogPlugin() {
  const install = (middlewares) => installActionLogRoutes(middlewares, { log: getActionLog(), readRequestBody: readRequestBodyCapped });
  return {
    name: 'gev-action-log',
    configureServer(server) { install(server.middlewares); },
    configurePreviewServer(server) { install(server.middlewares); },
  };
}
