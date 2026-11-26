/**
 * serverImportGraph.test.mjs — server code must never load Vite.
 *
 * The standalone server (Bun single-file binary, plan/bun-binary-design.md)
 * hosts the same plugin factories vite.config.js mounts, without Vite. Vite
 * pulls in native addons (rollup, lightningcss, @tailwindcss/oxide, fsevents)
 * that cannot be bundled, so no module reachable from a server plugin may
 * import `vite`, `vite.config.js`, `@vitejs/*`, `vite-plugin-*` or
 * `@tailwindcss/vite`.
 *
 * The walk is static and deliberately simple: a regex over every non-comment
 * line for `from '…'`, side-effect `import '…'` and `import('…')`, relative
 * specifiers resolved on disk under the repo, bare specifiers checked by name
 * and not followed into node_modules.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const VITE_CONFIG = path.join(REPO_ROOT, 'vite.config.js');

// Server modules: the binary entry and its standalone server,
// serverPluginAssembly.mjs (every server plugin the standalone server
// mounts), the config helpers vite.config.js and the binary share, and the
// plugin modules themselves (also reachable through the assembly; listed
// so each stays an explicit entry). The classification test below fails when
// vite.config.js imports a src/ module that is in neither list.
const SERVER_ENTRY_MODULES = [
  'src/server/binaryEntry.mjs', // the Bun single-file binary's bootstrap
  'src/server/standaloneServer.mjs',
  'src/server/serverPluginAssembly.mjs',
  'src/config/dotenvPrecedence.mjs',
  'src/config/bootProvenance.mjs',
  'src/config/clientEnv.mjs',
  'src/data/overpassProxy.mjs',
  'src/data/celestrakProxy.mjs',
  'src/data/tomtomProxy.mjs',
  'src/data/firmsProxy.mjs',
  'src/data/myMapsProxy.mjs',
  'src/data/adsbdbProxy.mjs',
  'src/data/gbfsProxy.mjs',
  'src/data/rocketLaunchesProxy.mjs',
  'src/data/googlePlacesContextProxy.mjs',
  'src/data/googleTilesProxy.mjs',
  'src/data/googleGeocodeProxy.mjs',
  'src/data/cctvProxy.mjs',
  'src/data/osrmRouteProxy.mjs',
  'src/data/openSkyProxy.mjs',
  'src/data/adsbLolProxy.mjs',
  'src/data/trackBackfillProxies.mjs',
  'src/data/aisLiveProxy.mjs',
  'src/data/militaryInstallationsProxy.mjs',
  'src/auth/authPlugin.mjs',
  'src/admin/users/adminUsersPlugin.mjs',
  'src/data/radioBrowserProxy.mjs',
  'src/data/regionalProxyHandlers.mjs',
  'src/keySetupCore.mjs',
  'src/admin/keys/providerKeyStore.mjs',
  'src/admin/keys/adminKeysRoutes.mjs',
  'src/admin/audit/adminAuditLog.mjs',
  'src/admin/log/serverLogPlugin.mjs',
  'src/admin/health/systemHealthPlugin.mjs',
  'src/server/proxyInfra.mjs',
  'src/data/terrainHeightsPlugin.mjs',
  'src/voice/openAiVoiceProxy.mjs',
  'src/data/nominatimSearchProxy.mjs',
];

// Modules vite.config.js imports only for the Vite build/dev wiring; they are
// never part of the standalone server.
const BUILD_ONLY_MODULES = [
  'src/server/devServerExposure.mjs', // fs.deny + open-in-editor block
  'src/admin/adminRoute.mjs', // skipOnReactPages(cesium())
];

const FORBIDDEN_PACKAGE = /^(vite(\/.*)?|@vitejs\/.+|vite-plugin-.+|@tailwindcss\/vite(\/.*)?)$/;
const RESOLVE_SUFFIXES = ['', '.mjs', '.js', '.jsx', '.cjs', '/index.mjs', '/index.js'];
const SPECIFIER_PATTERNS = [
  /\bfrom\s*['"]([^'"]+)['"]/g,
  /^\s*import\s*['"]([^'"]+)['"]/g,
  /\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
];

/** Static import specifiers of a source text, skipping comment lines. */
function importSpecifiers(source) {
  const specifiers = [];
  for (const line of source.split('\n')) {
    const trimmed = line.trimStart();
    if (trimmed.startsWith('//') || trimmed.startsWith('*') || trimmed.startsWith('/*')) continue;
    for (const pattern of SPECIFIER_PATTERNS) {
      for (const match of line.matchAll(pattern)) specifiers.push(match[1]);
    }
  }
  return specifiers;
}

/** Resolve a relative specifier to an existing file, or null. */
function resolveRelative(fromFile, specifier) {
  const base = path.resolve(path.dirname(fromFile), specifier);
  for (const suffix of RESOLVE_SUFFIXES) {
    const candidate = base + suffix;
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) return candidate;
  }
  return null;
}

/**
 * Walk the import graph from `entries` (repo-relative or absolute) and return
 * every forbidden import with the chain that reaches it, plus any relative
 * import that does not resolve.
 */
function findForbiddenImports(entries) {
  const parent = new Map();
  const queue = [];
  for (const entry of entries) {
    const file = path.resolve(REPO_ROOT, entry);
    assert.ok(fs.existsSync(file), `entry module missing: ${entry}`);
    parent.set(file, null);
    queue.push(file);
  }
  const chainTo = (file) => {
    const chain = [];
    for (let at = file; at; at = parent.get(at)) chain.unshift(path.relative(REPO_ROOT, at));
    return chain.join(' -> ');
  };
  const violations = [];
  const unresolved = [];
  while (queue.length > 0) {
    const file = queue.shift();
    for (const specifier of importSpecifiers(fs.readFileSync(file, 'utf8'))) {
      if (!specifier.startsWith('.')) {
        if (FORBIDDEN_PACKAGE.test(specifier)) violations.push(`${chainTo(file)} imports '${specifier}'`);
        continue;
      }
      const target = resolveRelative(file, specifier);
      if (!target) {
        unresolved.push(`${chainTo(file)} imports unresolved '${specifier}'`);
        continue;
      }
      if (target === VITE_CONFIG) {
        violations.push(`${chainTo(file)} imports '${specifier}' (vite.config.js)`);
        continue;
      }
      if (!parent.has(target)) {
        parent.set(target, file);
        queue.push(target);
      }
    }
  }
  return { violations, unresolved, visited: parent.size };
}

test('no server plugin module reaches vite, vite.config.js or a Vite plugin package', () => {
  const { violations, unresolved, visited } = findForbiddenImports(SERVER_ENTRY_MODULES);
  assert.ok(visited > SERVER_ENTRY_MODULES.length, `walk visited only ${visited} modules`);
  assert.deepEqual(unresolved, [], 'every relative import must resolve so the walk is complete');
  assert.deepEqual(violations, []);
});

test('every src/ module vite.config.js imports is classified as server entry or build-only', () => {
  const imported = importSpecifiers(fs.readFileSync(VITE_CONFIG, 'utf8'))
    .filter((specifier) => specifier.startsWith('./src/'))
    .map((specifier) => specifier.slice(2));
  const classified = new Set([...SERVER_ENTRY_MODULES, ...BUILD_ONLY_MODULES]);
  assert.ok(imported.includes('src/server/serverPluginAssembly.mjs'), 'vite.config.js imports were not found');
  assert.deepEqual(imported.filter((file) => !classified.has(file)), []);
});

test('the walker flags a vite.config.js import and a vite package import', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gev-import-graph-'));
  try {
    const rel = (name) => path.join(dir, name);
    const configSpecifier = path.relative(dir, VITE_CONFIG).split(path.sep).join('/');
    fs.writeFileSync(path.join(dir, 'entry.mjs'), "import { a } from './middle.mjs';\nexport { a };\n");
    fs.writeFileSync(
      path.join(dir, 'middle.mjs'),
      `/**\n * @returns {import('vite').Plugin}\n */\nimport { clientKey } from '${configSpecifier}';\nexport const a = clientKey;\n`,
    );
    fs.writeFileSync(path.join(dir, 'other.mjs'), "export const load = () => import('@vitejs/plugin-react');\n");
    const { violations } = findForbiddenImports([rel('entry.mjs'), rel('other.mjs')]);
    assert.equal(violations.length, 2, violations.join('\n'));
    const [configHit] = violations.filter((line) => line.endsWith('(vite.config.js)'));
    const [packageHit] = violations.filter((line) => line.endsWith("'@vitejs/plugin-react'"));
    assert.match(configHit, /entry\.mjs -> .*middle\.mjs imports /);
    assert.match(packageHit, /other\.mjs imports /);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
