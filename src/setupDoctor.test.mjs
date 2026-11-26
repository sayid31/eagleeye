import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
  bunProcessSpec,
  buildCapabilitySummary,
  CREDENTIALS,
  classifyNodeVersion,
  formatSetupReport,
  hasRequiredDependencies,
  inspectLocalCctvPacks,
  inspectPackageManager,
  isConfiguredValue,
  npmProcessSpec,
  readDoctorDotenvValue,
  resolveCredential,
} from '../scripts/setup-doctor.mjs';

const credential = (name) => CREDENTIALS.find((spec) => spec.name === name);
const BUN_OK = Object.freeze({ name: 'bun', available: true, version: '1.4.4' });
const noCredentials = () => Object.fromEntries(CREDENTIALS.map((spec) => [spec.name, { configured: false, source: null }]));

test('doctor distinguishes supported, usable EOL, and unsupported Node versions', () => {
  assert.equal(classifyNodeVersion('24.14.0').level, 'ok');
  assert.equal(classifyNodeVersion('26.1.0').level, 'ok');
  assert.equal(classifyNodeVersion('25.6.1').level, 'warn');
  assert.match(classifyNodeVersion('25.6.1').summary, /usable but EOL/);
  assert.equal(classifyNodeVersion('22.0.0').level, 'error');
  // A FUTURE Node is a warning, never an install-bricking refusal: the
  // no-terminal user it would stop cannot act on "install Node 24".
  assert.equal(classifyNodeVersion('27.0.0').level, 'warn');
  assert.match(classifyNodeVersion('27.0.0').summary, /newer than this release has verified/);
});

test('doctor rejects an empty node_modules and requires every direct package', () => {
  const root = mkdtempSync(path.join(tmpdir(), 'gev-doctor-deps-'));
  try {
    writeFileSync(path.join(root, 'package.json'), JSON.stringify({
      dependencies: { vite: '1.0.0' },
      devDependencies: { '@scope/tool': '1.0.0' },
    }));
    mkdirSync(path.join(root, 'node_modules'));
    assert.equal(hasRequiredDependencies(root), false);

    for (const packagePath of ['vite', '@scope/tool']) {
      const directory = path.join(root, 'node_modules', ...packagePath.split('/'));
      mkdirSync(directory, { recursive: true });
      writeFileSync(path.join(directory, 'package.json'), '{}');
    }
    assert.equal(hasRequiredDependencies(root), true);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('placeholder values are never counted as configured credentials', () => {
  assert.equal(isConfiguredValue(''), false);
  assert.equal(isConfiguredValue('your_google_maps_api_key_here'), false);
  assert.equal(isConfiguredValue('replace_me'), false);
  assert.equal(isConfiguredValue('configured-value'), true);
});

test('doctor selects a Windows-safe npm process without changing Unix behavior', () => {
  assert.deepEqual(npmProcessSpec('win32'), { command: 'npm.cmd', shell: true });
  assert.deepEqual(npmProcessSpec('darwin'), { command: 'npm', shell: false });
  assert.deepEqual(npmProcessSpec('linux'), { command: 'npm', shell: false });
});

test('doctor runs bun directly on Unix and through the shell on Windows', () => {
  assert.deepEqual(bunProcessSpec('win32'), { command: 'bun', shell: true });
  assert.deepEqual(bunProcessSpec('darwin'), { command: 'bun', shell: false });
  assert.deepEqual(bunProcessSpec('linux'), { command: 'bun', shell: false });
});

test('doctor reports the Bun version when bun answers --version', () => {
  const calls = [];
  const spawn = (command, args, options) => {
    calls.push({ command, args, shell: options.shell });
    return { status: 0, stdout: '1.4.4\n' };
  };
  assert.deepEqual(
    inspectPackageManager('bun', bunProcessSpec('linux'), spawn),
    { name: 'bun', available: true, version: '1.4.4' },
  );
  assert.deepEqual(calls, [{ command: 'bun', args: ['--version'], shell: false }]);
});

test('doctor treats a missing bun as not ready and says how to fix it', () => {
  // spawnSync reports ENOENT as status null plus an error, never a throw.
  const spawn = () => ({ status: null, stdout: null, error: new Error('spawnSync bun ENOENT') });
  const missing = inspectPackageManager('bun', bunProcessSpec('linux'), spawn);
  assert.deepEqual(missing, { name: 'bun', available: false, version: null });

  const output = formatSetupReport({
    ready: false,
    node: { level: 'ok', version: '26.6.0', summary: 'supported runtime' },
    packageManager: missing,
    dependenciesInstalled: false,
    credentials: noCredentials(),
    capabilities: buildCapabilitySummary({}),
  });
  assert.match(output, /\[ERROR\] Bun was not found/);
  assert.match(output, /install it from https:\/\/bun\.sh/);
  assert.match(output, /Node stays the runtime/);
  assert.match(output, /dependencies missing; run bun install/);
  assert.match(output, /Setup needs attention/);
  assert.doesNotMatch(output, /npm/);
});

test('doctor names Bun as package manager and Node as runtime when both are present', () => {
  const output = formatSetupReport({
    ready: true,
    node: { level: 'ok', version: '26.6.0', summary: 'supported runtime' },
    packageManager: BUN_OK,
    dependenciesInstalled: true,
    credentials: noCredentials(),
    capabilities: buildCapabilitySummary({}),
  });
  assert.match(output, /\[OK\] Node 26\.6\.0: supported runtime/);
  assert.match(output, /\[OK\] Bun 1\.4\.4 \(package manager; Node stays the runtime\)/);
  assert.match(output, /Ready\. Run bun run dev, then open/);
});

test('the Pinokio install report still checks npm, which that path installs with', () => {
  const output = formatSetupReport({
    ready: true,
    node: { level: 'ok', version: '24.14.0', summary: 'supported' },
    packageManager: { name: 'npm', available: true, version: '11.0.0' },
    dependenciesInstalled: true,
    credentials: noCredentials(),
    capabilities: buildCapabilitySummary({}),
  }, { readyMessage: 'Ready. Return to Pinokio and choose Start.' });
  assert.match(output, /\[OK\] npm 11\.0\.0/);
  assert.doesNotMatch(output, /Bun/);
});

test('doctor recognizes every OpenSky OAuth keychain alias used by dev-fresh', () => {
  assert.deepEqual(
    credential('OPENSKY_CLIENT_ID').keychain,
    [
      ['opensky-network', 'client_id'],
      ['opensky-network', 'client-id'],
      ['opensky-network', 'client'],
      ['opensky-network', 'api-key'],
      ['opensky', 'client_id'],
      ['opensky', 'client-id'],
      ['opensky', 'client'],
      ['opensky', 'api-key'],
    ],
  );
  assert.deepEqual(
    credential('OPENSKY_CLIENT_SECRET').keychain,
    [
      ['opensky-network', 'client_secret'],
      ['opensky-network', 'client-secret'],
      ['opensky-network', 'secret'],
      ['opensky', 'client_secret'],
      ['opensky', 'client-secret'],
      ['opensky', 'secret'],
    ],
  );
});

test('Pinokio-scoped diagnosis ignores Keychain items its start path does not import', () => {
  const root = mkdtempSync(path.join(tmpdir(), 'gev-pinokio-doctor-'));
  try {
    const spec = credential('OPENAI_API_KEY');
    const keychainLookup = () => true;
    assert.deepEqual(resolveCredential(spec, {
      environment: {},
      rootDir: root,
      keychainLookup,
    }), { configured: true, source: 'macOS Keychain' });
    assert.deepEqual(resolveCredential(spec, {
      includeKeychain: false,
      environment: {},
      rootDir: root,
      keychainLookup,
    }), { configured: false, source: null });
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('Pinokio-scoped diagnosis does not count dotenv values shadowed by blank app fields', () => {
  const root = mkdtempSync(path.join(tmpdir(), 'gev-pinokio-doctor-env-'));
  try {
    const spec = credential('GOOGLE_MAPS_API_KEY');
    writeFileSync(path.join(root, '.env.local'), 'GOOGLE_MAPS_API_KEY=dotenv-only\n');
    assert.deepEqual(resolveCredential(spec, {
      environment: { GOOGLE_MAPS_API_KEY: '' },
      rootDir: root,
      keychainLookup: () => false,
    }), { configured: true, source: 'dotenv files' });
    assert.deepEqual(resolveCredential(spec, {
      authoritativeEnvironment: true,
      environment: { GOOGLE_MAPS_API_KEY: '' },
      rootDir: root,
      keychainLookup: () => false,
    }), { configured: false, source: null });
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('doctor reads the dotenv ladder without requiring Vite to be installed', () => {
  const root = mkdtempSync(path.join(tmpdir(), 'gev-doctor-'));
  try {
    writeFileSync(path.join(root, '.env'), 'GEV_TEST_KEY=base\n');
    writeFileSync(path.join(root, '.env.local'), 'GEV_TEST_KEY=local\n');
    writeFileSync(path.join(root, '.env.development.local'), 'GEV_TEST_KEY=mode-local\n');
    assert.equal(readDoctorDotenvValue('GEV_TEST_KEY', root), 'mode-local');
    assert.equal(readDoctorDotenvValue('not valid', root), '');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('doctor describes the credential ladder without exposing values', () => {
  const credentials = {
    GOOGLE_MAPS_API_KEY: { configured: false },
    CESIUM_ION_TOKEN: { configured: true, source: 'environment' },
    OPENAI_API_KEY: { configured: true, source: 'dotenv files' },
    AISSTREAM_API_KEY: { configured: false },
    FIRMS_MAP_KEY: { configured: false },
    TOMTOM_API_KEY: { configured: false },
    OPENSKY_CLIENT_ID: { configured: false },
    OPENSKY_CLIENT_SECRET: { configured: false },
    LL2_API_TOKEN: { configured: true, source: 'environment' },
  };
  const capabilities = buildCapabilitySummary(credentials);
  assert.match(capabilities.map, /Google Photorealistic 3D Tiles through Cesium ion/);
  assert.match(capabilities.map, /Bing and world-terrain stacks/);
  assert.equal(capabilities.voice, 'available');
  assert.match(capabilities.missions, /token allowance/);
  assert.equal(capabilities.flights, 'OpenSky OAuth credentials not configured');

  const report = formatSetupReport({
    ready: true,
    node: { version: '25.6.1', level: 'warn', summary: 'usable but EOL' },
    packageManager: BUN_OK,
    dependenciesInstalled: true,
    credentials,
    capabilities,
  });
  assert.doesNotMatch(report, /configured-value/);
  assert.match(report, /Cesium ion \(environment\)/);
  assert.match(report, /Launch Library 2 \(environment\)/);

  const pinokioReport = formatSetupReport({
    ready: true,
    node: { version: '24.14.0', level: 'ok', summary: 'supported' },
    packageManager: BUN_OK,
    dependenciesInstalled: true,
    credentials,
    capabilities,
  }, { readyMessage: 'Ready. Return to Pinokio and choose Start.' });
  assert.match(pinokioReport, /Return to Pinokio and choose Start/);
  assert.doesNotMatch(pinokioReport, /bun run dev/);
});

test('doctor sends Keychain-backed reports to dev-fresh and describes OpenSky as presence only', () => {
  const credentials = Object.fromEntries([
    'GOOGLE_MAPS_API_KEY',
    'CESIUM_ION_TOKEN',
    'OPENAI_API_KEY',
    'AISSTREAM_API_KEY',
    'FIRMS_MAP_KEY',
    'TOMTOM_API_KEY',
    'OPENSKY_CLIENT_ID',
    'OPENSKY_CLIENT_SECRET',
    'LL2_API_TOKEN',
  ].map((name) => [name, { configured: false }]));
  credentials.GOOGLE_MAPS_API_KEY = { configured: true, source: 'macOS Keychain' };
  credentials.OPENSKY_CLIENT_ID = { configured: true, source: 'environment' };
  credentials.OPENSKY_CLIENT_SECRET = { configured: true, source: 'environment' };
  const capabilities = buildCapabilitySummary(credentials);
  const output = formatSetupReport({
    ready: true,
    node: { level: 'ok', version: '24.14.0', summary: 'supported' },
    packageManager: BUN_OK,
    dependenciesInstalled: true,
    capabilities,
    credentials,
  });
  assert.match(output, /Run \.\/scripts\/dev-fresh\.sh/);
  assert.doesNotMatch(output, /Run bun run dev/);
  assert.match(capabilities.flights, /credentials present/);
  assert.match(capabilities.flights, /runtime mode and validity not verified/);
  assert.doesNotMatch(capabilities.flights, /polling/);
});

test('doctor never calls a dependency-missing setup ready', () => {
  const credentials = Object.fromEntries([
    'GOOGLE_MAPS_API_KEY',
    'CESIUM_ION_TOKEN',
    'OPENAI_API_KEY',
    'AISSTREAM_API_KEY',
    'FIRMS_MAP_KEY',
    'TOMTOM_API_KEY',
    'OPENSKY_CLIENT_ID',
    'OPENSKY_CLIENT_SECRET',
    'LL2_API_TOKEN',
  ].map((name) => [name, { configured: false }]));
  const output = formatSetupReport({
    ready: false,
    node: { level: 'ok', version: '24.14.0', summary: 'supported' },
    packageManager: BUN_OK,
    dependenciesInstalled: false,
    capabilities: buildCapabilitySummary(credentials),
    credentials,
  });
  assert.match(output, /dependencies missing; run bun install/);
  assert.match(output, /Setup needs attention/);
  assert.doesNotMatch(output, /Ready\. Run/);
});

test('doctor reports the local Indonesia CCTV pack by path and count, never its contents', () => {
  const root = mkdtempSync(path.join(tmpdir(), 'gev-doctor-cctv-'));
  try {
    const [absent] = inspectLocalCctvPacks({ environment: {}, rootDir: root });
    assert.equal(absent.status, 'absent');
    assert.equal(absent.summary, 'Indonesia CCTV pack: not installed (path .gev-data/cctv/indonesia_unofficial.json)');

    // The dotenv override is honoured like the server's, and the line shows only a count.
    writeFileSync(path.join(root, 'pack.json'), '[{"id":"a","url":"https://cctv.example.test/a.m3u8"}]');
    writeFileSync(path.join(root, '.env'), 'CCTV_INDONESIA_UNOFFICIAL_FILE=pack.json\n');
    const [installed] = inspectLocalCctvPacks({ environment: {}, rootDir: root });
    assert.equal(installed.summary, 'Indonesia CCTV pack: installed (1 camera, path pack.json)');

    const report = formatSetupReport({
      ready: true,
      node: { version: '24.14.0', level: 'ok', summary: 'supported' },
      packageManager: BUN_OK,
      dependenciesInstalled: true,
      credentials: Object.fromEntries(CREDENTIALS.map((spec) => [spec.name, { configured: false, source: null }])),
      capabilities: buildCapabilitySummary({}),
      cctvPacks: [absent],
    });
    assert.match(report, /Indonesia CCTV pack: not installed \(path \.gev-data\/cctv\/indonesia_unofficial\.json\)/);
    assert.doesNotMatch(report, /example\.test/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
