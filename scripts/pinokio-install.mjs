#!/usr/bin/env node
import { realpathSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { applyPinokioEnvironment } from './pinokio-environment.mjs';
import { checkBunVersion } from './bun-version.mjs';
import { bunProcessSpec, formatSetupReport, inspectPackageManager, inspectSetup } from './setup-doctor.mjs';

const MODULE_PATH = fileURLToPath(import.meta.url);
const ROOT = realpathSync(path.resolve(path.dirname(MODULE_PATH), '..'));
const READY_FILE = path.join(ROOT, 'pinokio', '.installed');

export function runChecked(command, args, { shell = false } = {}) {
  const result = spawnSync(command, args, {
    cwd: ROOT,
    env: { ...process.env, PUPPETEER_SKIP_DOWNLOAD: '1' },
    shell,
    stdio: 'inherit',
  });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status || 1);
}

/** The dependency install this launcher runs: Bun from the committed bun.lock, never re-resolved. */
export function pinokioInstallCommand(platform = process.platform) {
  const bun = bunProcessSpec(platform);
  return { command: bun.command, args: ['install', '--frozen-lockfile'], shell: bun.shell };
}

/**
 * Refuse before installing when bun is missing or too old to read bun.lock, so the
 * user sees the found and required versions instead of Bun's lockfile parse error.
 */
export function assertUsableBun(probe = () => inspectPackageManager('bun', bunProcessSpec())) {
  const found = probe();
  const verdict = checkBunVersion(found.available ? found.version : null);
  if (!verdict.ok) {
    console.error(`[Pinokio] ${verdict.message}`);
    process.exit(1);
  }
  console.log(`[Pinokio] ${verdict.message}`);
}

export function installPinokioDependencies() {
  applyPinokioEnvironment();
  rmSync(READY_FILE, { force: true });
  assertUsableBun();
  const install = pinokioInstallCommand();
  runChecked(install.command, install.args, { shell: install.shell });

  // Pinokio starts Vite directly and loads only its ENVIRONMENT file plus the
  // normal dotenv ladder. Unlike dev-fresh.sh, it does not import macOS
  // Keychain items, so its install report must describe that exact runtime.
  const report = inspectSetup({
    includeKeychain: false,
    // The raw app ENVIRONMENT file was applied above. Even an empty field now
    // shadows Vite's dotenv ladder, so diagnosis must stop there instead of
    // claiming a dotenv-only value will reach the launched app.
    authoritativeEnvironment: true,
  });
  console.log(`\n${formatSetupReport(report, {
    readyMessage: 'Ready. Return to Pinokio and choose Start.',
  })}\n`);
  if (!report.ready) process.exit(1);

  writeFileSync(READY_FILE, `${new Date().toISOString()}\n`, { mode: 0o600 });
  console.log('[Pinokio] Installation ready.');
}

export function isDirectInvocation(
  invokedPath = process.argv[1],
  modulePath = MODULE_PATH,
) {
  if (typeof invokedPath !== 'string' || invokedPath.length === 0) return false;
  if (typeof modulePath !== 'string' || modulePath.length === 0) return false;
  try {
    return realpathSync(path.resolve(invokedPath)) === realpathSync(path.resolve(modulePath));
  } catch {
    return path.resolve(invokedPath) === path.resolve(modulePath);
  }
}

if (isDirectInvocation()) {
  installPinokioDependencies();
}
