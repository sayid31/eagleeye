// src/server/serverPluginAssembly.test.mjs — the shared server plugin list
// and the standalone installer (no Vite).
//
// The process moves into a temp dir BEFORE the assembly is imported: several
// proxy modules resolve `.gev-cache` from process.cwd() at import time, and
// nothing here may write into the repo's .gev-cache or .gev-data.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { EXPECTED_GATES } from '../auth/__fixtures__/expectedApiGates.mjs';

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'gev-plugin-assembly-'));
process.chdir(TMP);

const { createServerPlugins, installServerPlugins } = await import('./serverPluginAssembly.mjs');
const { createMiddlewareHost } = await import('./middlewareHost.mjs');
const { registeredApiRoutes } = await import('../auth/apiRouteRegistry.mjs');

const servers = [];
after(() => {
  for (const server of servers) server.httpServer.emit('close');
  process.chdir(os.tmpdir());
  fs.rmSync(TMP, { recursive: true, force: true });
});

/** Fake env, test-only values; the auth database points into the temp dir. */
const FAKE_ENV = {
  AUTH_DATABASE_FILE: path.join(TMP, '.gev-data', 'auth.db'),
  BETTER_AUTH_SECRET: 'test-only-secret-0123456789abcdef0123456789', // test-only
  GOOGLE_MAPS_API_KEY: '',
};

const PROVENANCE = Object.freeze({
  launcherAtBoot: undefined,
  providerEnvAtBoot: Object.freeze({}),
  devFreshExternalKeysAtBoot: new Set(),
});

const SERVER_PLUGIN_NAMES = [
  'gev-server-log-watch', 'gev-auth', 'gev-avatar-proxy', 'gev-admin-users', 'gev-server-log', 'gev-action-log',
  'opensky-proxy', 'celestrak-proxy', 'tomtom-proxy', 'firms-proxy', 'mymaps-proxy',
  'rocket-launches-proxy', 'terrain-heights-proxy', 'adsbdb-proxy', 'overpass-proxy',
  'osrm-route-proxy', 'military-installations-proxy', 'regional-brief-proxy',
  'weather-effects-proxy', 'cctv-proxy', 'radio-browser-proxy', 'gbfs-proxy',
  'adsblol-proxy', 'ais-live-proxy', 'track-backfill-proxies', 'openai-voice-proxy',
  'google-places-context-proxy', 'google-tiles-proxy', 'google-geocode-proxy',
  'nominatim-search-proxy', 'gev-admin-keys', 'gev-system-health',
];

const BUILD_ONLY_NAME = /open-in-editor|cesium|react|tailwind|skip-on-react/i;

function plugins(options = {}) {
  return createServerPlugins({ rootDir: TMP, appVersion: '0.0.0-test', provenance: PROVENANCE, env: FAKE_ENV, ...options });
}

/** A standalone-server shim: a real middleware host, a fake httpServer that never listens. */
function shim() {
  const httpServer = Object.assign(new EventEmitter(), { address: () => ({ port: 0 }) });
  const server = {
    middlewares: createMiddlewareHost(),
    httpServer,
    config: { root: TMP, server: { port: 0 }, preview: { port: 0 } },
  };
  servers.push(server);
  return server;
}

test('the server plugins come in registration order, with no build-only plugin', () => {
  const names = plugins().map((plugin) => plugin.name);
  assert.deepEqual(names, SERVER_PLUGIN_NAMES);
  assert.deepEqual(names.filter((name) => BUILD_ONLY_NAME.test(name)), []);
});

test('includeAdminKeys: false leaves only the admin keys plugin out', () => {
  const names = plugins({ includeAdminKeys: false }).map((plugin) => plugin.name);
  assert.deepEqual(names, SERVER_PLUGIN_NAMES.filter((name) => name !== 'gev-admin-keys'));
});

test('rootDir and provenance are required', () => {
  assert.throws(() => createServerPlugins({ appVersion: '0', provenance: PROVENANCE }), /rootDir/);
  assert.throws(() => createServerPlugins({ rootDir: TMP, appVersion: '0' }), /provenance/);
});

test('installing on a standalone shim registers exactly the gated API table, auth in preview mode', async () => {
  const server = shim();
  const list = plugins();
  const hookUsed = new Map();
  for (const plugin of list) {
    for (const hook of ['configurePreviewServer', 'configureServer']) {
      const original = plugin[hook];
      if (typeof original !== 'function') continue;
      plugin[hook] = function spy(...args) {
        hookUsed.set(plugin.name, hook);
        return original.apply(this, args);
      };
    }
  }

  const installed = await installServerPlugins(server, list);

  assert.deepEqual(installed, SERVER_PLUGIN_NAMES, 'every plugin, adminKeys included despite its apply filter');
  assert.equal(hookUsed.get('gev-auth'), 'configurePreviewServer');
  assert.equal(hookUsed.get('opensky-proxy'), 'configureServer', 'a dev-only proxy still mounts');
  assert.equal(hookUsed.get('gev-admin-keys'), 'configureServer');
  const routes = Object.fromEntries(registeredApiRoutes(server).map(({ prefix, gate }) => [prefix, gate]));
  assert.deepEqual(routes, EXPECTED_GATES);
  // The Action Log works the same in the standalone binary: both routes are mounted by the shared assembly.
  assert.equal(routes['/api/actions'], 'open');
  assert.equal(routes['/api/admin/actions'], 'super');
});

test('post hooks run after every plugin is installed, in order', async () => {
  const order = [];
  const fake = (name) => ({
    name,
    configureServer() { order.push(`install ${name}`); return () => { order.push(`post ${name}`); }; },
  });
  const server = { middlewares: { use() {} } };
  const installed = await installServerPlugins(server, [fake('a'), { name: 'no-hook' }, fake('b')]);
  assert.deepEqual(installed, ['a', 'b']);
  assert.deepEqual(order, ['install a', 'install b', 'post a', 'post b']);
});

test('a failing hook names the plugin', async () => {
  const server = { middlewares: { use() {} } };
  const broken = { name: 'broken', configurePreviewServer() { throw new Error('boom'); } };
  await assert.rejects(installServerPlugins(server, [broken]), /server plugin broken: boom/);
  await assert.rejects(installServerPlugins({}, []), /middlewares\.use/);
});
