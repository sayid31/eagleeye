#!/usr/bin/env node
import { existsSync, readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { parseEnv } from 'node:util';
import { fileURLToPath } from 'node:url';
import { selectMapStartupRoute } from '../src/mapStartup.js';
import { DEFAULT_AUTH_DATABASE_FILE } from '../src/auth/authEnv.mjs';
import { READINESS_MESSAGES_EN, authReadinessChecks } from '../src/auth/authReadiness.mjs';
import { readinessFactsFromFile } from '../src/auth/authReadinessFacts.mjs';
import { CCTV_LOCAL_PACKS, describeLocalPack, readLocalPack } from '../src/data/cctvLocalPack.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export const CREDENTIALS = Object.freeze([
  { name: 'GOOGLE_MAPS_API_KEY', label: 'Google Maps', keychain: [['google-maps-api', 'api-key'], ['google-maps-api', 'default'], ['google-maps-api', 'key']] },
  { name: 'CESIUM_ION_TOKEN', label: 'Cesium ion', keychain: [['cesium-ion', 'token']] },
  { name: 'OPENAI_API_KEY', label: 'OpenAI voice', keychain: [['openai-api', 'api-key']] },
  { name: 'AISSTREAM_API_KEY', label: 'AISStream vessels', keychain: [['aisstream-api', 'api-key']] },
  { name: 'FIRMS_MAP_KEY', label: 'NASA FIRMS fires', keychain: [['firms-map', 'map-key']] },
  { name: 'TOMTOM_API_KEY', label: 'TomTom traffic', keychain: [['tomtom-api', 'api-key']] },
  {
    name: 'OPENSKY_CLIENT_ID',
    label: 'OpenSky client ID',
    keychain: ['opensky-network', 'opensky'].flatMap((service) => (
      ['client_id', 'client-id', 'client', 'api-key'].map((account) => [service, account])
    )),
  },
  {
    name: 'OPENSKY_CLIENT_SECRET',
    label: 'OpenSky client secret',
    keychain: ['opensky-network', 'opensky'].flatMap((service) => (
      ['client_secret', 'client-secret', 'secret'].map((account) => [service, account])
    )),
  },
  { name: 'LL2_API_TOKEN', label: 'Launch Library 2', keychain: [] },
]);

export function isConfiguredValue(value) {
  const normalized = String(value || '').trim();
  return normalized.length > 0 && !/^(your_|replace_|example|changeme)/i.test(normalized);
}

export function classifyNodeVersion(version = process.versions.node) {
  const [major = 0, minor = 0] = String(version).split('.').map(Number);
  if (major === 24 && minor >= 14) {
    return { level: 'ok', summary: 'supported LTS and calibrated for release gates' };
  }
  if (major === 26) return { level: 'ok', summary: 'supported runtime' };
  if (major === 25) {
    return { level: 'warn', summary: 'usable but EOL; allocation benchmarks will be skipped' };
  }
  if (major < 24 || (major === 24 && minor < 14)) {
    return { level: 'error', summary: 'too old; install Node 24.14 or newer' };
  }
  // NEWER than this release has verified is a warning, never a refusal: a
  // future Node must not brick a no-terminal install with advice its user
  // cannot follow. Too-old stays an error above — old runtimes genuinely fail.
  return { level: 'warn', summary: 'newer than this release has verified; Node 24.14.x or 26.x is the tested path' };
}

/** Verify that every direct package declared by this checkout is present. */
export function hasRequiredDependencies(rootDir = ROOT) {
  try {
    const manifest = JSON.parse(readFileSync(path.join(rootDir, 'package.json'), 'utf8'));
    const packages = new Set([
      ...Object.keys(manifest.dependencies || {}),
      ...Object.keys(manifest.devDependencies || {}),
    ]);
    return packages.size > 0 && [...packages].every((name) => (
      existsSync(path.join(rootDir, 'node_modules', ...name.split('/'), 'package.json'))
    ));
  } catch {
    return false;
  }
}

/** Return the npm command and spawn mode required by the target platform (Pinokio install path). */
export function npmProcessSpec(platform = process.platform) {
  const windows = platform === 'win32';
  return { command: windows ? 'npm.cmd' : 'npm', shell: windows };
}

/** Return the Bun command and spawn mode; a Windows shell resolves bun.exe and npm-installed bun.cmd alike. */
export function bunProcessSpec(platform = process.platform) {
  return { command: 'bun', shell: platform === 'win32' };
}

/** Probe a package manager with `--version`; `spawn` is injectable so tests need no real binary. */
export function inspectPackageManager(name, spec, spawn = spawnSync) {
  const result = spawn(spec.command, ['--version'], { encoding: 'utf8', shell: spec.shell });
  return result.status === 0
    ? { name, available: true, version: String(result.stdout || '').trim() }
    : { name, available: false, version: null };
}

function packageManagerLine(manager) {
  if (manager.name === 'npm') return manager.available ? `[OK] npm ${manager.version}` : '[ERROR] npm was not found';
  return manager.available
    ? `[OK] Bun ${manager.version} (package manager; Node stays the runtime)`
    : '[ERROR] Bun was not found. It installs dependencies and runs the scripts (Node stays the runtime); install it from https://bun.sh';
}

/** Read one key from Vite's dotenv file ladder without depending on Vite. */
export function readDoctorDotenvValue(
  variableName,
  rootDir = ROOT,
  mode = 'development',
) {
  const key = String(variableName || '').trim();
  if (!/^[A-Z_][A-Z0-9_]*$/i.test(key)) return '';

  const values = {};
  for (const filename of ['.env', '.env.local', `.env.${mode}`, `.env.${mode}.local`]) {
    const filepath = path.join(rootDir, filename);
    if (!existsSync(filepath)) continue;
    try {
      Object.assign(values, parseEnv(readFileSync(filepath, 'utf8')));
    } catch {
      // A malformed optional dotenv file must not crash the setup diagnosis.
    }
  }
  return String(values[key] ?? '');
}

function hasKeychainItem(service, account) {
  if (process.platform !== 'darwin') return false;
  const result = spawnSync('security', [
    'find-generic-password',
    '-s', service,
    '-a', account,
  ], { stdio: 'ignore' });
  return result.status === 0;
}

export function resolveCredential(spec, {
  includeKeychain = true,
  authoritativeEnvironment = false,
  environment = process.env,
  rootDir = ROOT,
  keychainLookup = hasKeychainItem,
} = {}) {
  const environmentDefinesKey = Object.prototype.hasOwnProperty.call(environment, spec.name);
  if (isConfiguredValue(environment[spec.name])) return { configured: true, source: 'environment' };
  if (authoritativeEnvironment && environmentDefinesKey) return { configured: false, source: null };
  if (isConfiguredValue(readDoctorDotenvValue(spec.name, rootDir))) return { configured: true, source: 'dotenv files' };
  if (includeKeychain && spec.keychain.some(([service, account]) => keychainLookup(service, account))) {
    return { configured: true, source: 'macOS Keychain' };
  }
  return { configured: false, source: null };
}

export function buildCapabilitySummary(credentials) {
  const configured = (name) => credentials[name]?.configured === true;
  const route = selectMapStartupRoute({
    googleProxyAvailable: configured('GOOGLE_MAPS_API_KEY'),
    cesiumToken: configured('CESIUM_ION_TOKEN') ? 'configured' : '',
  });
  return {
    map: route === 'google-direct'
      ? 'Google Photorealistic 3D Tiles (direct, through the server-side /api/google/3dtiles proxy)'
      : route === 'google-ion'
        ? 'Google Photorealistic 3D Tiles through Cesium ion; Bing and world-terrain stacks available'
        : 'Esri World Imagery (keyless satellite basemap) with keyless terrain',
    flights: configured('OPENSKY_CLIENT_ID') && configured('OPENSKY_CLIENT_SECRET')
      ? 'OpenSky OAuth credentials present (runtime mode and validity not verified)'
      : 'OpenSky OAuth credentials not configured',
    voice: configured('OPENAI_API_KEY') ? 'available' : 'off until an OpenAI key is added',
    vessels: configured('AISSTREAM_API_KEY') ? 'live AISStream feed' : 'off until an AISStream key is added',
    fires: configured('FIRMS_MAP_KEY') ? 'live NASA FIRMS feed' : 'off until a FIRMS key is added',
    traffic: configured('TOMTOM_API_KEY') ? 'live TomTom flow' : 'built-in traffic simulation',
    missions: configured('LL2_API_TOKEN')
      ? 'Launch Library 2 token allowance'
      : 'Launch Library 2 public access',
  };
}

/**
 * Local CCTV pack status as the server would see it (shell env wins over the dotenv
 * ladder). Reports a camera count and path, never file contents.
 */
export function inspectLocalCctvPacks({ environment = process.env, rootDir = ROOT } = {}) {
  return Object.entries(CCTV_LOCAL_PACKS).map(([packId, spec]) => {
    const env = Object.fromEntries([spec.envVar, spec.enabledVar].map((name) => [
      name,
      String(environment[name] ?? '').trim() ? environment[name] : readDoctorDotenvValue(name, rootDir),
    ]));
    const pack = readLocalPack(packId, { env, cwd: rootDir });
    return { packId, status: pack.status, summary: describeLocalPack(pack, { cwd: rootDir }) };
  });
}

/** Diagnose the runtime, package manager (Bun by default; the Pinokio install passes 'npm'), deps and keys. */
export function inspectSetup({ includeKeychain = true, authoritativeEnvironment = false, packageManager = 'bun' } = {}) {
  const node = classifyNodeVersion();
  const manager = packageManager === 'npm'
    ? inspectPackageManager('npm', npmProcessSpec())
    : inspectPackageManager('bun', bunProcessSpec());
  const credentials = Object.fromEntries(CREDENTIALS.map((spec) => [
    spec.name,
    resolveCredential(spec, { includeKeychain, authoritativeEnvironment }),
  ]));
  const dependenciesInstalled = hasRequiredDependencies();
  return {
    ready: node.level !== 'error' && manager.available && dependenciesInstalled,
    node: { version: process.versions.node, ...node },
    packageManager: manager,
    dependenciesInstalled,
    credentials,
    capabilities: buildCapabilitySummary(credentials),
    cctvPacks: inspectLocalCctvPacks(),
  };
}

function symbol(level) {
  if (level === 'ok') return 'OK';
  if (level === 'warn') return 'WARN';
  return 'ERROR';
}

export function formatSetupReport(report, { readyMessage } = {}) {
  const manager = report.packageManager;
  const hasKeychainSource = Object.values(report.credentials || {})
    .some((credential) => credential?.source === 'macOS Keychain');
  const resolvedReadyMessage = readyMessage || (hasKeychainSource
    ? 'Ready. Run ./scripts/dev-fresh.sh, then open http://localhost:4173.'
    : `Ready. Run ${manager.name} run dev, then open http://localhost:4173.`);
  const lines = [
    "EagleEye View setup doctor",
    '',
    `[${symbol(report.node.level)}] Node ${report.node.version}: ${report.node.summary}`,
    packageManagerLine(manager),
    report.dependenciesInstalled ? '[OK] dependencies installed' : `[WARN] dependencies missing; run ${manager.name} install`,
    '',
    `Map:     ${report.capabilities.map}`,
    `Flights: ${report.capabilities.flights}`,
    `Voice:   ${report.capabilities.voice}`,
    `Claude voice (alt.): ${report.capabilities.claudeVoice}`,
    `Vessels: ${report.capabilities.vessels}`,
    `Fires:   ${report.capabilities.fires}`,
    `Traffic: ${report.capabilities.traffic}`,
    `Missions: ${report.capabilities.missions}`,
    ...(report.cctvPacks || []).map((pack) => pack.summary),
    '',
    'Configured providers:',
    ...CREDENTIALS.map((spec) => {
      const state = report.credentials[spec.name];
      return state.configured
        ? `  [OK] ${spec.label} (${state.source})`
        : `  [--] ${spec.label}`;
    }),
    '',
    report.ready
      ? resolvedReadyMessage
      : 'Setup needs attention before the app can start.',
  ];
  return lines.join('\n');
}

/** Env names the auth readiness checks read (values never leave the check functions). */
export const AUTH_DOCTOR_ENV = Object.freeze(['BETTER_AUTH_SECRET', 'ADMIN_SESSION_SECRET', 'SUPER_ADMIN_EMAILS', 'BETTER_AUTH_URL', 'HOST', 'AUTH_DATABASE_FILE']);

/** Auth env as the server would see it: a non-empty shell value wins over the dotenv ladder. */
export function authDoctorEnv(environment = process.env, rootDir = ROOT) {
  return Object.fromEntries(AUTH_DOCTOR_ENV.map((name) => [
    name,
    String(environment[name] ?? '').trim() ? environment[name] : readDoctorDotenvValue(name, rootDir),
  ]));
}

/**
 * Login readiness (plan/auth/06): secret, SUPER_ADMIN_EMAILS, which env emails can
 * sign in, blocked promotions, public exposure — counts and names only.
 */
export async function inspectAuthReadiness({ environment = process.env, rootDir = ROOT, readFacts = readinessFactsFromFile } = {}) {
  const env = authDoctorEnv(environment, rootDir);
  const file = path.resolve(rootDir, String(env.AUTH_DATABASE_FILE || '').trim() || DEFAULT_AUTH_DATABASE_FILE);
  return authReadinessChecks({ env, facts: await readFacts(file, env.SUPER_ADMIN_EMAILS) });
}

export function formatAuthReadiness(checks) {
  return ['Login (auth) readiness:', ...checks.map((item) => `  [${symbol(item.level)}] ${READINESS_MESSAGES_EN[item.id](item.params)}`)].join('\n');
}

const invokedPath = process.argv[1] ? path.resolve(process.argv[1]) : '';
if (invokedPath === fileURLToPath(import.meta.url)) {
  const report = inspectSetup();
  // Reported, not gating: the app still boots (with the login notice) while auth is unconfigured.
  report.auth = await inspectAuthReadiness();
  if (process.argv.includes('--json')) console.log(JSON.stringify(report, null, 2));
  else console.log(`${formatSetupReport(report)}\n\n${formatAuthReadiness(report.auth)}`);
  if (!report.ready) process.exitCode = 1;
}
