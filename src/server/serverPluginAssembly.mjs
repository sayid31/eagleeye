// src/server/serverPluginAssembly.mjs
/**
 * The ordered list of SERVER plugins (login guard, admin routes, every
 * upstream proxy), shared by vite.config.js (dev/preview) and the standalone
 * binary server, plus the installer the standalone server uses to host them
 * without Vite.
 *
 * Moved out of vite.config.js unchanged: the same factories, the same
 * constructor arguments, the same order. Build-only plugins
 * (`blockOpenInEditor`, `cesium`, `skipOnReactPages`, `react`, `tailwindcss`)
 * stay in vite.config.js; this module must never import `vite`,
 * `vite.config.js` or a Vite plugin package (serverImportGraph.test.mjs).
 *
 * @module server/serverPluginAssembly
 */

import { overpassProxy } from '../data/overpassProxy.mjs';
import { celestrakProxy } from '../data/celestrakProxy.mjs';
import { tomtomProxy } from '../data/tomtomProxy.mjs';
import { firmsProxy } from '../data/firmsProxy.mjs';
import { myMapsProxy } from '../data/myMapsProxy.mjs';
import { adsbdbProxy } from '../data/adsbdbProxy.mjs';
import { gbfsProxy } from '../data/gbfsProxy.mjs';
import { rocketLaunchesProxy } from '../data/rocketLaunchesProxy.mjs';
import { googlePlacesContextProxy } from '../data/googlePlacesContextProxy.mjs';
import { googleTilesProxy } from '../data/googleTilesProxy.mjs';
import { googleGeocodeProxy } from '../data/googleGeocodeProxy.mjs';
import { cctvProxy } from '../data/cctvProxy.mjs';
import { osrmRouteProxy } from '../data/osrmRouteProxy.mjs';
import { openSkyProxy } from '../data/openSkyProxy.mjs';
import { adsbLolProxy } from '../data/adsbLolProxy.mjs';
import { trackBackfillProxies } from '../data/trackBackfillProxies.mjs';
import { aisLiveProxy, aisStreamKeyEvidence } from '../data/aisLiveProxy.mjs';
import { militaryInstallationsProxy } from '../data/militaryInstallationsProxy.mjs';
import { radioBrowserProxy } from '../data/radioBrowserProxy.mjs';
import { regionalBriefProxy, weatherEffectsProxy } from '../data/regionalProxyHandlers.mjs';
import { terrainHeightsProxy } from '../data/terrainHeightsPlugin.mjs';
import { nominatimSearchProxy } from '../data/nominatimSearchProxy.mjs';
import { openAiVoiceProxy } from '../voice/openAiVoiceProxy.mjs';
import { authPlugin } from '../auth/authPlugin.mjs';
import { avatarProxy } from '../auth/avatarProxy.mjs';
import { adminUsersPlugin } from '../admin/users/adminUsersPlugin.mjs';
import { createProviderKeyStore } from '../admin/keys/providerKeyStore.mjs';
import { adminKeysPlugin } from '../admin/keys/adminKeysRoutes.mjs';
import { createAdminAuditLog } from '../admin/audit/adminAuditLog.mjs';
import { serverLogPlugin, serverLogWatchPlugin } from '../admin/log/serverLogPlugin.mjs';
import { actionLogPlugin } from '../admin/actions/actionLogPlugin.mjs';
import { mirrorAdminAudit } from '../admin/actions/actionLogProducers.mjs';
import { systemHealthPlugin } from '../admin/health/systemHealthPlugin.mjs';

/**
 * Builds the server plugins in registration order:
 * serverLogWatch → auth → adminUsers → serverLog → actionLog → every upstream proxy →
 * nominatimSearch → adminKeys (optional) → systemHealth.
 *
 * Creates the owner audit log and the provider-key store (/admin → API Keys)
 * once per call; the store is handed the BOOT provenance so a restart's
 * re-evaluation cannot reclassify keys.
 *
 * @param {object} options
 * @param {string} options.rootDir App root (where `.env`, `pinokio/` and `.gev-data/` live).
 * @param {string|undefined} options.appVersion package.json version (System Health).
 * @param {import('../config/bootProvenance.mjs').BootProvenance} options.provenance From `captureBootProvenance`.
 * @param {Record<string, string|undefined>} [options.env=process.env] Live env the login guard and key store read.
 * @param {boolean} [options.includeAdminKeys=true] Mount /api/admin/keys (the binary's `GEV_ADMIN_KEYS=0` turns it off).
 * @param {(server: object) => boolean} [options.adminKeysRestart] Passed to `adminKeysPlugin` as `restart`
 *   only when given; without it Vite keeps `server.restart` and a shim without one gets the soft restart.
 * @returns {object[]} Vite-shaped plugin objects.
 */
export function createServerPlugins({
  rootDir, appVersion, provenance, env = process.env, includeAdminKeys = true, adminKeysRestart,
} = {}) {
  if (typeof rootDir !== 'string' || rootDir === '') {
    throw new TypeError('createServerPlugins: rootDir must be a non-empty path');
  }
  if (!provenance || typeof provenance !== 'object') {
    throw new TypeError('createServerPlugins: provenance is required (captureBootProvenance())');
  }

  /** Owner audit trail, shown on /admin → Audit Log (names and codes only, never values). */
  const adminAudit = createAdminAuditLog({ onRecord: (entry) => mirrorAdminAudit(entry) });

  /** The provider-key store behind /admin → API Keys (src/admin/keys/providerKeyStore.mjs). */
  const providerKeyStore = createProviderKeyStore({
    rootDir,
    launcherAtBoot: provenance.launcherAtBoot,
    providerEnvAtBoot: provenance.providerEnvAtBoot,
    devFreshExternalAtBoot: provenance.devFreshExternalKeysAtBoot,
    env,
  });

  return [
    // First of the server plugins: its watches must see every /api response,
    // including the login guard's 401/403.
    serverLogWatchPlugin(),
    // Login guard: before every page rewrite, route and proxy below.
    authPlugin({ env: () => env, rootDir }),
    avatarProxy(), // GET /api/me/avatar (the actor's own Google photo)
    adminUsersPlugin(), // /api/admin/users, login-log, audit (account) — before serverLogPlugin's legacy audit
    serverLogPlugin({ audit: adminAudit, aisFeedEvidence: aisStreamKeyEvidence }),
    actionLogPlugin(), // POST /api/actions + GET /api/admin/actions (the Action Log)
    openSkyProxy(),
    celestrakProxy(),
    tomtomProxy(),
    firmsProxy(),
    myMapsProxy(),
    rocketLaunchesProxy(),
    terrainHeightsProxy(),
    adsbdbProxy(),
    overpassProxy(),
    osrmRouteProxy(),
    militaryInstallationsProxy(),
    regionalBriefProxy(),
    weatherEffectsProxy(),
    cctvProxy(),
    radioBrowserProxy(),
    gbfsProxy(),
    adsbLolProxy(),
    aisLiveProxy(),
    trackBackfillProxies(),
    openAiVoiceProxy({ audit: adminAudit }),
    googlePlacesContextProxy(),
    googleTilesProxy(),
    googleGeocodeProxy(),
    nominatimSearchProxy(),
    // Provider keys are managed only from /admin → API Keys.
    ...(includeAdminKeys
      ? [adminKeysPlugin({
        store: providerKeyStore,
        audit: adminAudit,
        aisFeedEvidence: aisStreamKeyEvidence,
        ...(adminKeysRestart ? { restart: adminKeysRestart } : {}),
      })]
      : []),
    systemHealthPlugin({ keyStore: providerKeyStore, audit: adminAudit, aisFeedEvidence: aisStreamKeyEvidence, appVersion }),
  ];
}

/**
 * Installs server plugins on a Vite-shaped server shim
 * `{ middlewares, httpServer, config, restart }` (the standalone server).
 *
 * - Each plugin's `configurePreviewServer` runs if it has one, else its
 *   `configureServer`: the login guard then boots in preview mode (no `/@fs/`
 *   allowance, preview port), while proxies that define only the dev hook
 *   still mount. Hooks run in list order and are awaited, as Vite does.
 * - A function a hook returns is a post hook; all of them run after every
 *   plugin is installed, in the same order.
 * - `apply` is ignored, so adminKeys (whose `apply` keeps it to `vite dev`)
 *   is installed too. The standalone server is neither `vite dev` nor
 *   `vite preview`, so Vite's command filter has no meaning there; whether
 *   adminKeys is mounted is decided by `createServerPlugins`'s
 *   `includeAdminKeys`, and without `server.restart` it soft-restarts.
 * - Plugins with neither hook (none today) are skipped.
 *
 * @param {object} server Shim with `middlewares.use`, `httpServer`, `config` and `restart`.
 * @param {object[]} plugins From {@link createServerPlugins}.
 * @returns {Promise<string[]>} Names of the plugins whose hook ran, in order.
 */
export async function installServerPlugins(server, plugins) {
  if (!server || typeof server.middlewares?.use !== 'function') {
    throw new TypeError('installServerPlugins: server.middlewares.use is required');
  }
  const installed = [];
  const postHooks = [];
  for (const plugin of plugins) {
    const hook = plugin?.configurePreviewServer ?? plugin?.configureServer;
    if (typeof hook !== 'function') continue;
    try {
      const post = await hook.call(plugin, server);
      if (typeof post === 'function') postHooks.push({ name: plugin.name, post });
    } catch (error) {
      throw new Error(`Failed to install server plugin ${plugin.name}: ${error?.message || error}`, { cause: error });
    }
    installed.push(plugin.name);
  }
  for (const { name, post } of postHooks) {
    try {
      await post();
    } catch (error) {
      throw new Error(`Failed to run the post hook of server plugin ${name}: ${error?.message || error}`, { cause: error });
    }
  }
  return installed;
}
