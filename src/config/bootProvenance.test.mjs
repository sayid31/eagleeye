import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { captureBootProvenance, readAppVersion } from './bootProvenance.mjs';
import { knownKeySetupEnvVars } from '../keySetupCore.mjs';

// Values below are test-only fixtures, never real credentials.
const [KEY_A, KEY_B, KEY_C] = [...knownKeySetupEnvVars()];

/** Clears the per-process memo so each test captures from scratch. */
function resetMemo(t) {
  const clear = () => {
    delete globalThis.__GEV_BOOT_PROVENANCE;
    delete globalThis.__GEV_PROVIDER_ENV_AT_BOOT;
  };
  clear();
  t.after(clear);
}

test('captures launcher, trimmed provider values and dev-fresh names', (t) => {
  resetMemo(t);
  const boot = captureBootProvenance({
    GEV_LAUNCHER: 'dev-fresh',
    [KEY_A]: '  test-value-1  ',
    GEV_KEY_SETUP_EXTERNAL_KEYS: ` ${KEY_A} ,NOT_A_PROVIDER_KEY,, ${KEY_B}`,
  });
  assert.equal(boot.launcherAtBoot, 'dev-fresh');
  assert.equal(boot.providerEnvAtBoot[KEY_A], 'test-value-1');
  assert.deepEqual(Object.keys(boot.providerEnvAtBoot).sort(), [...knownKeySetupEnvVars()].sort());
  assert.deepEqual([...boot.devFreshExternalKeysAtBoot].sort(), [KEY_A, KEY_B].sort());
  assert.equal(Object.isFrozen(boot.providerEnvAtBoot), true);
});

test('the memo is first-call-wins, even after .env values reach the env', (t) => {
  resetMemo(t);
  const env = { GEV_LAUNCHER: 'pinokio', [KEY_A]: '' };
  const first = captureBootProvenance(env);
  // What loadCheckoutEnv does next: copy dotenv values into the same env.
  Object.assign(env, { GEV_LAUNCHER: 'injected-by-dotenv', [KEY_A]: 'test-value-2', GEV_KEY_SETUP_EXTERNAL_KEYS: KEY_A });
  const second = captureBootProvenance(env, { launcher: 'binary' });
  assert.equal(second.launcherAtBoot, 'pinokio');
  assert.equal(second.providerEnvAtBoot, first.providerEnvAtBoot, 'same frozen snapshot object');
  assert.equal(second.providerEnvAtBoot[KEY_A], '', 'the dotenv value never becomes boot provenance');
  assert.equal(second.devFreshExternalKeysAtBoot.size, 0);
});

test('the provider snapshot is shared through globalThis.__GEV_PROVIDER_ENV_AT_BOOT', (t) => {
  resetMemo(t);
  const boot = captureBootProvenance({ [KEY_A]: 'test-value-3' });
  assert.equal(globalThis.__GEV_PROVIDER_ENV_AT_BOOT, boot.providerEnvAtBoot);
  // A snapshot taken first by vite.config.js (same `??=` on the same global) is reused.
  resetMemo(t);
  const earlier = Object.freeze({ [KEY_A]: 'test-value-4' });
  globalThis.__GEV_PROVIDER_ENV_AT_BOOT = earlier;
  assert.equal(captureBootProvenance({ [KEY_A]: 'test-value-5' }).providerEnvAtBoot, earlier);
});

test('the module keeps the exact memo expression keySetupCore.test.mjs looks for', () => {
  const source = readFileSync(new URL('./bootProvenance.mjs', import.meta.url), 'utf8');
  assert.match(source, /globalThis\.__GEV_PROVIDER_ENV_AT_BOOT \?\?= Object\.freeze\(/);
});

test('a launcher override wins over GEV_LAUNCHER; undefined falls back to it', (t) => {
  resetMemo(t);
  assert.equal(captureBootProvenance({ GEV_LAUNCHER: 'pinokio' }, { launcher: 'binary' }).launcherAtBoot, 'binary');
  resetMemo(t);
  assert.equal(captureBootProvenance({ GEV_LAUNCHER: 'pinokio' }, { launcher: undefined }).launcherAtBoot, 'pinokio');
});

test('empty and missing values are treated as today', (t) => {
  resetMemo(t);
  const boot = captureBootProvenance({ GEV_LAUNCHER: '', [KEY_A]: '', [KEY_B]: '   ', GEV_KEY_SETUP_EXTERNAL_KEYS: '' });
  assert.equal(boot.launcherAtBoot, '', 'GEV_LAUNCHER is passed through raw, as vite.config.js did');
  assert.equal(boot.providerEnvAtBoot[KEY_A], '');
  assert.equal(boot.providerEnvAtBoot[KEY_B], '', 'whitespace-only is absent');
  assert.equal(boot.providerEnvAtBoot[KEY_C], '', 'a missing key is recorded as absent');
  assert.equal(boot.devFreshExternalKeysAtBoot.size, 0);
  resetMemo(t);
  assert.equal(captureBootProvenance({}).launcherAtBoot, undefined);
});

test('each call returns its own dev-fresh Set, so callers cannot change the memo', (t) => {
  resetMemo(t);
  const first = captureBootProvenance({ GEV_KEY_SETUP_EXTERNAL_KEYS: KEY_A });
  first.devFreshExternalKeysAtBoot.add(KEY_B);
  assert.deepEqual([...captureBootProvenance().devFreshExternalKeysAtBoot], [KEY_A]);
});

test('defaults to process.env when no env is passed', (t) => {
  resetMemo(t);
  const saved = process.env.GEV_LAUNCHER;
  t.after(() => {
    if (saved === undefined) delete process.env.GEV_LAUNCHER;
    else process.env.GEV_LAUNCHER = saved;
  });
  process.env.GEV_LAUNCHER = 'test-launcher';
  assert.equal(captureBootProvenance().launcherAtBoot, 'test-launcher');
});

test('readAppVersion reads package.json from the given root', (t) => {
  const dir = mkdtempSync(path.join(tmpdir(), 'gev-version-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name: 'fixture', version: '9.8.7' }));
  assert.equal(readAppVersion(dir), '9.8.7');
  const repoRoot = fileURLToPath(new URL('../..', import.meta.url));
  const expected = JSON.parse(readFileSync(path.join(repoRoot, 'package.json'), 'utf8')).version;
  assert.equal(readAppVersion(repoRoot), expected);
});

test('readAppVersion names the file when it cannot be read', (t) => {
  const dir = mkdtempSync(path.join(tmpdir(), 'gev-version-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  assert.throws(() => readAppVersion(dir), (error) => {
    assert.match(error.message, /Failed to read the app version from .*package\.json/);
    assert.equal(error.cause.code, 'ENOENT');
    return true;
  });
  writeFileSync(path.join(dir, 'package.json'), '{ not json');
  assert.throws(() => readAppVersion(dir), /Failed to read the app version/);
});
