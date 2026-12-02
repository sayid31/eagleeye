/**
 * cctvCatalogDiskCache.mjs — on-disk copy of the built CCTV source catalog, so
 * a cold server start serves cameras at once instead of waiting ~10 s for the
 * live open-data feeds. Node-only.
 *
 * The file holds camera stream URLs, so it lives only under
 * `runtimeCacheDir()` (`.gev-cache/`: gitignored, denied by the dev server's
 * `fs.deny` — devServerExposure.mjs — and never part of the binary's embedded
 * asset source) and is written owner-only (0600). Nothing here logs a row.
 *
 * A copy is valid only for the configuration it was built from: the
 * fingerprint hashes every CCTV env setting (never stored raw — CCTV_SOURCES_JSON
 * can hold URLs) plus the size and mtime of the source file and the local pack.
 * Editing the pack or a setting therefore invalidates it.
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { runtimeCacheDir } from '../server/runtimeRoot.mjs';

/** File name under runtimeCacheDir(). */
export const CCTV_CATALOG_CACHE_FILE = 'cctv-catalog.json';

/** Bump when the stored shape changes; older files are ignored. */
export const CCTV_CATALOG_CACHE_VERSION = 1;

/** Owner read/write only: the rows carry stream URLs. */
export const CCTV_CATALOG_CACHE_MODE = 0o600;

/** Env settings that shape the catalog (cctvSourceCatalog + per-provider loaders). */
export const CCTV_CATALOG_ENV_KEYS = Object.freeze([
  'CCTV_AUSTIN_MAX_SOURCES', 'CCTV_AUSTIN_ROWS_URL', 'CCTV_CALTRANS_DISTRICTS',
  'CCTV_CALTRANS_MAX_SOURCES', 'CCTV_FORCE_AUSTIN', 'CCTV_INDONESIA_UNOFFICIAL_ENABLED',
  'CCTV_INDONESIA_UNOFFICIAL_FILE', 'CCTV_MAX_SOURCES', 'CCTV_PREFER_AUSTIN',
  'CCTV_SOURCES_FILE', 'CCTV_SOURCES_JSON', 'CCTV_TFL_ENABLED', 'CCTV_TFL_MAX_SOURCES',
]);

/**
 * Absolute path of the catalog copy.
 * @param {{cwd?: string}} [options]
 * @returns {string}
 */
export function catalogCachePath({ cwd } = {}) {
  return path.join(runtimeCacheDir(cwd ? { cwd } : {}), CCTV_CATALOG_CACHE_FILE);
}

/** `size:mtimeMs` of a file, or `absent`. */
function fileStamp(file, fsImpl) {
  try {
    const stat = fsImpl.statSync(file);
    return `${stat.size}:${stat.mtimeMs}`;
  } catch {
    return 'absent'; // a missing file is a valid, fingerprinted state
  }
}

/**
 * Fingerprint of the configuration a catalog was built from.
 * @param {object} options
 * @param {Record<string, string|undefined>} [options.env]
 * @param {string[]} [options.files] Absolute paths whose size/mtime matter.
 * @param {typeof fs} [options.fsImpl]
 * @returns {string} Hex sha256.
 */
export function catalogFingerprint({ env = process.env, files = [], fsImpl = fs } = {}) {
  const settings = CCTV_CATALOG_ENV_KEYS.map((key) => [key, env[key] ?? null]);
  const stamps = files.map((file) => [file, fileStamp(file, fsImpl)]);
  return crypto.createHash('sha256')
    .update(JSON.stringify({ v: CCTV_CATALOG_CACHE_VERSION, settings, stamps }))
    .digest('hex');
}

/**
 * Reads the catalog copy. Never throws, never returns a reason that quotes
 * the file's contents.
 * @param {object} options
 * @param {string} options.file
 * @param {string} options.fingerprint Expected fingerprint.
 * @param {typeof fs} [options.fsImpl]
 * @returns {{status: 'hit'|'absent'|'stale-config'|'invalid', sources: object[], builtAt?: number}}
 */
export function readCatalogCache({ file, fingerprint, fsImpl = fs }) {
  let raw;
  try {
    raw = fsImpl.readFileSync(file, 'utf8');
  } catch {
    return { status: 'absent', sources: [] }; // first run, or the cache was cleared
  }
  try {
    const parsed = JSON.parse(raw);
    if (parsed?.version !== CCTV_CATALOG_CACHE_VERSION || !Array.isArray(parsed.sources)) {
      return { status: 'invalid', sources: [] };
    }
    if (parsed.fingerprint !== fingerprint) return { status: 'stale-config', sources: [] };
    return { status: 'hit', sources: parsed.sources, builtAt: Number(parsed.builtAt) || 0 };
  } catch {
    return { status: 'invalid', sources: [] }; // truncated/corrupt file: rebuilt and overwritten
  }
}

/**
 * Writes the catalog copy atomically (temp file + rename), owner-only.
 * @param {object} options
 * @param {string} options.file
 * @param {string} options.fingerprint
 * @param {object[]} options.sources
 * @param {number} [options.builtAt]
 * @param {typeof fs} [options.fsImpl]
 * @throws {Error} With the file path (never the contents) when the write fails.
 */
export function writeCatalogCache({ file, fingerprint, sources, builtAt = Date.now(), fsImpl = fs }) {
  const tmp = `${file}.${process.pid}.tmp`;
  try {
    fsImpl.mkdirSync(path.dirname(file), { recursive: true });
    const body = JSON.stringify({ version: CCTV_CATALOG_CACHE_VERSION, fingerprint, builtAt, sources });
    fsImpl.writeFileSync(tmp, body, { mode: CCTV_CATALOG_CACHE_MODE });
    fsImpl.chmodSync(tmp, CCTV_CATALOG_CACHE_MODE); // umask-proof, and fixes a pre-existing tmp
    fsImpl.renameSync(tmp, file);
  } catch (err) {
    try { fsImpl.rmSync(tmp, { force: true }); } catch { /* best-effort cleanup; the original error matters */ }
    throw new Error(`Failed to write the CCTV catalog cache ${file}: ${err?.code || err?.message || err}`, { cause: err });
  }
}
