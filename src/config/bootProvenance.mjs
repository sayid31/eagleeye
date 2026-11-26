// src/config/bootProvenance.mjs
/**
 * Boot provenance for Provider Settings (/admin → API Keys): which launcher
 * started this process and which provider values existed BEFORE the checkout's
 * dotenv files were copied into process.env. providerKeyStore uses it to
 * decide which values it owns and which are external (read-only).
 *
 * Moved out of vite.config.js (LAUNCHER_AT_BOOT, PROVIDER_ENV_AT_BOOT,
 * DEV_FRESH_EXTERNAL_KEYS_AT_BOOT, APP_VERSION) so the standalone binary
 * server can compute the same values without importing Vite.
 *
 * Memoized per PROCESS on globalThis, not per module: a panel save sets its
 * values live on process.env and then restarts the server in-process, and Vite
 * re-evaluates (re-bundles) its config there, so a module-level memo would be
 * lost. A recomputed snapshot would classify the panel's own keys as external
 * until a full relaunch.
 * - `globalThis.__GEV_PROVIDER_ENV_AT_BOOT` keeps its name and value (the frozen
 *   provider snapshot), so this module and today's vite.config.js share it.
 * - `globalThis.__GEV_BOOT_PROVENANCE` holds the launcher and the dev-fresh
 *   names. Unlike today's vite.config.js, which re-reads those two on each
 *   config evaluation, they are first-call-wins too, so a restart after `.env`
 *   was loaded cannot pick up a `GEV_LAUNCHER` a project `.env` injected.
 *
 * @module config/bootProvenance
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { knownKeySetupEnvVars } from '../keySetupCore.mjs';

/**
 * @typedef {object} BootProvenance
 * @property {string|undefined} launcherAtBoot `GEV_LAUNCHER` (or the override) before dotenv loading.
 * @property {Readonly<Record<string, string>>} providerEnvAtBoot Trimmed provider values ('' = absent).
 * @property {Set<string>} devFreshExternalKeysAtBoot Names dev-fresh.sh marked as external (a fresh copy per call).
 */

/**
 * Parses dev-fresh.sh's names-only `GEV_KEY_SETUP_EXTERNAL_KEYS` marker,
 * keeping only names Provider Settings knows.
 *
 * @param {string|undefined} raw Comma-separated env var names.
 * @returns {string[]}
 */
function parseExternalKeyNames(raw) {
  const known = knownKeySetupEnvVars();
  return String(raw ?? '')
    .split(',')
    .map((name) => name.trim())
    .filter((name) => known.has(name));
}

/**
 * Captures the boot provenance once per process and returns it. Call it
 * BEFORE dotenv files are loaded into process.env; later calls (also after a
 * restart re-evaluation) return the first capture and ignore their arguments.
 *
 * @param {Record<string, string|undefined>} [env=process.env] Env to snapshot.
 * @param {object} [options]
 * @param {string} [options.launcher] Launcher name that overrides `env.GEV_LAUNCHER`
 *   (the binary passes `'binary'`); `undefined` falls back to the env.
 * @returns {BootProvenance}
 */
export function captureBootProvenance(env = process.env, { launcher } = {}) {
  const boot = globalThis.__GEV_BOOT_PROVENANCE ??= Object.freeze({
    launcherAtBoot: launcher ?? env.GEV_LAUNCHER,
    devFreshExternalKeys: Object.freeze(parseExternalKeyNames(env.GEV_KEY_SETUP_EXTERNAL_KEYS)),
  });
  const providerEnvAtBoot = globalThis.__GEV_PROVIDER_ENV_AT_BOOT ??= Object.freeze(Object.fromEntries(
    [...knownKeySetupEnvVars()].map((name) => [name, String(env[name] ?? '').trim()]),
  ));
  return {
    launcherAtBoot: boot.launcherAtBoot,
    providerEnvAtBoot,
    devFreshExternalKeysAtBoot: new Set(boot.devFreshExternalKeys),
  };
}

/**
 * Reads the app version from `<rootDir>/package.json` (stamped on browser
 * Server Log entries). Takes the root explicitly because inside the binary
 * the module's own directory is the virtual `/$bunfs`.
 *
 * @param {string} rootDir Directory holding package.json.
 * @returns {string|undefined} The `version` field.
 */
export function readAppVersion(rootDir) {
  const file = path.join(rootDir, 'package.json');
  try {
    return JSON.parse(readFileSync(file, 'utf8')).version;
  } catch (error) {
    throw new Error(`Failed to read the app version from ${file}: ${error.message}`, { cause: error });
  }
}
