/**
 * Vite configuration for EagleEye View — a cinematic geospatial app.
 *
 * Wires three shared modules into Vite:
 *
 *   - src/server/serverPluginAssembly.mjs — `createServerPlugins()`, the
 *     ordered SERVER plugins (login guard, admin routes, every upstream
 *     proxy). The standalone binary server mounts the same list without
 *     Vite, so read that module for the registration order and for which
 *     module owns each `/api/*` route.
 *   - src/config/clientEnv.mjs — `clientEnvDefines()`, the
 *     `import.meta.env.*` defines: the Cesium ion token, and only a BOOLEAN
 *     for whether a server-side Google key exists (the Google key itself
 *     never ships). `GEV_CLIENT_ENV=runtime` turns the two env-derived values
 *     into reads of `globalThis.__GEV_CLIENT_ENV__` (the binary build).
 *   - src/config/bootProvenance.mjs — `captureBootProvenance()`, which must
 *     run when THIS module first loads (before the dotenv files are copied
 *     into process.env), so it is called at the top level below.
 *
 * The build-only plugins (open-in-editor block, Cesium, React, Tailwind) and
 * the dev-server settings (host, fs.deny, framing headers) stay here.
 *
 * A handful of names are re-exported below purely so
 * `src/data/regionalProxy.test.mjs` and `src/nominatimSearchProxy.test.mjs`
 * keep working without a test-file edit; each comes from the module that
 * owns the real implementation. Server code never imports this file.
 *
 * @module vite.config
 */

import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { defineConfig, loadEnv } from 'vite';
import cesium from 'vite-plugin-cesium';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

import { loadCheckoutEnv } from './src/config/dotenvPrecedence.mjs';
import { captureBootProvenance, readAppVersion } from './src/config/bootProvenance.mjs';
import { clientEnvDefines } from './src/config/clientEnv.mjs';
import { devServerFsDeny, blockOpenInEditor } from './src/server/devServerExposure.mjs';
import { skipOnReactPages } from './src/admin/adminRoute.mjs';
import { createServerPlugins } from './src/server/serverPluginAssembly.mjs';

// Re-exported for src/data/regionalProxy.test.mjs.
export {
  requiredFiniteQueryNumber,
  validRegionalPoint,
  regionalBriefHasAnySource,
} from './src/data/regionalProxyHandlers.mjs';
export {
  makeRateLimiter,
  clientKey,
  readResponseJsonCapped,
  readResponseTextCapped,
  coalesceProxyRequest,
} from './src/server/proxyInfra.mjs';
export { LL2_CACHE_TTL_MS, launchLibraryRequestHeaders } from './src/data/rocketLaunchesProxy.mjs';
export { keylessGooglePlacesResponse } from './src/data/googlePlacesContextProxy.mjs';
export { validMilitaryInstallationBox } from './src/data/militaryInstallationsProxy.mjs';
export { adsbLolFallbackAnchor } from './src/data/openSkyProxy.mjs';
// Re-exported for src/nominatimSearchProxy.test.mjs.
export { nominatimSearchProxy } from './src/data/nominatimSearchProxy.mjs';

/** Resolve __dirname for ESM context. */
const __dirname = path.dirname(fileURLToPath(import.meta.url));

/**
 * Launcher + provider values captured at MODULE LOAD, before the config
 * factory's loadEnv() copies dotenv files into process.env. Memoized per
 * process on globalThis, so server.restart()'s in-process re-evaluation of
 * this config cannot reclassify the panel's own keys as external.
 */
const BOOT_PROVENANCE = captureBootProvenance(process.env);

/** package.json version, for the browser Server Log entries. */
const APP_VERSION = readAppVersion(__dirname);

/**
 * Main Vite configuration factory.
 *
 * Loads .env files via Vite's loadEnv, registers Cesium + the shared server
 * plugins, configures the dev server host/port, and exposes the Cesium ion
 * token plus non-secret flags to the client as import.meta.env defines.
 */
export default defineConfig(({ mode }) => {
  // Load only this checkout's dotenv files. A real shell/Keychain value still
  // wins, an EMPTY one counts as absence (loadEnv itself defers to empties, so
  // they must be pruned before it reads), and no sibling workspace is
  // consulted implicitly — see src/config/dotenvPrecedence.mjs.
  loadCheckoutEnv({ target: process.env, loadEnv, mode, dir: __dirname });
  const env = { ...process.env };
  const localAllowedHosts = ['localhost', '127.0.0.1', '.local'];
  return {
    plugins: [
      blockOpenInEditor(),
      skipOnReactPages(cesium()),
      // React is for the /admin dashboard and /login only; the map app stays plain JS.
      react({ include: /src\/(admin|login|components|lib)\/.*\.jsx$/ }),
      tailwindcss(), // processes only CSS that imports it (src/ui/app.css); the map's CSS never does
      // Login guard, admin routes and every upstream proxy, in registration order.
      ...createServerPlugins({ rootDir: __dirname, appVersion: APP_VERSION, provenance: BOOT_PROVENANCE }),
    ],
    server: {
      host: env.HOST || 'localhost',
      port: parseInt(env.PORT, 10) || 4173,
      // When binding to all interfaces, allow any host; otherwise restrict to local names
      allowedHosts: (env.HOST === '0.0.0.0' || env.HOST === '::')
        ? true
        : localAllowedHosts,
      fs: {
        // Credentials + runtime data (.gev-cache, .gev-data, logs/, *.db, *.jsonl) — see devServerExposure.mjs.
        deny: devServerFsDeny(__dirname),
      },
      // Framing protection belongs on the APP DOCUMENT, not on API responses:
      // a browser evaluates frame-ancestors against the framed page's own
      // navigation response. Without this, a hostile page could frame
      // `/app?setup=1`, align a lure over Provider Settings, and have the framed
      // app issue a perfectly same-origin credential write that passes every
      // Host/Origin check. These headers apply to everything this dev server
      // serves, which is what makes that attack impossible rather than unlikely.
      headers: {
        'X-Frame-Options': 'DENY',
        'Content-Security-Policy': "frame-ancestors 'none'",
      },
    },
    resolve: { alias: { '@': path.resolve(__dirname, 'src') } },
    // Browser-visible values via import.meta.env.* (src/config/clientEnv.mjs).
    // GOOGLE_MAPS_API_KEY is deliberately absent: Google 3D Tiles and
    // Geocoding go through the /api/google/* proxies, so the browser only
    // learns that a key exists. The app version is stamped on browser Server
    // Log entries (to reproduce a bug).
    define: clientEnvDefines(env, { runtime: process.env.GEV_CLIENT_ENV === 'runtime', appVersion: APP_VERSION }),
    build: {
      // The Cesium engine bundle is inherently large; raise the warning ceiling
      // so the build log isn't dominated by an expected chunk-size notice.
      chunkSizeWarningLimit: 1500,
      rollupOptions: {
        input: {
          main: path.resolve(__dirname, 'index.html'),
          admin: path.resolve(__dirname, 'admin.html'),
          login: path.resolve(__dirname, 'login.html'),
          landing: path.resolve(__dirname, 'landing.html'),
        },
      },
    },
  };
});
