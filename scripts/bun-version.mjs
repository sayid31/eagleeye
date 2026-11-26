// scripts/bun-version.mjs — the minimum Bun that can read this checkout's bun.lock.
//
// bun.lock is lockfileVersion 2. Bun 1.3.x stops with "Unknown lockfile version"
// (verified with 1.3.11), Bun 1.4.0 installs it; older Pinokio releases install
// Bun 1.3.11, so the Pinokio install path checks the version before installing.

/** Oldest Bun that reads lockfileVersion 2 (`bun.lock`). */
export const MIN_BUN_VERSION = '1.4.0';

/** Parse "1.4.4", "v1.4.4" or "1.4.4-canary.1" into [major, minor, patch]; null when unparseable. */
export function parseBunVersion(value) {
  const match = /^v?(\d+)\.(\d+)\.(\d+)/.exec(String(value ?? '').trim());
  return match ? match.slice(1, 4).map(Number) : null;
}

/** True when `version` is at least `minimum` (both plain x.y.z). */
export function isBunVersionAtLeast(version, minimum = MIN_BUN_VERSION) {
  const found = parseBunVersion(version);
  const floor = parseBunVersion(minimum);
  if (!found || !floor) return false;
  for (let index = 0; index < 3; index += 1) {
    if (found[index] !== floor[index]) return found[index] > floor[index];
  }
  return true;
}

/**
 * Decide whether the Bun found (`null` when bun is not on PATH) can install this checkout.
 * Returns `{ ok, message }`; the message names the found version and the minimum.
 */
export function checkBunVersion(foundVersion, minimum = MIN_BUN_VERSION) {
  if (foundVersion === null || foundVersion === undefined || String(foundVersion).trim() === '') {
    return { ok: false, message: `Bun was not found; this project needs Bun ${minimum} or newer to install its dependencies — update Pinokio, or install Bun from https://bun.sh` };
  }
  const version = String(foundVersion).trim();
  if (!parseBunVersion(version)) {
    return { ok: false, message: `Bun reported an unreadable version (${version}); this project needs Bun ${minimum} or newer — update Pinokio` };
  }
  return isBunVersionAtLeast(version, minimum)
    ? { ok: true, message: `Bun ${version} (needs ${minimum} or newer)` }
    : { ok: false, message: `Bun ${version} is too old; this project needs Bun ${minimum} or newer — update Pinokio` };
}
