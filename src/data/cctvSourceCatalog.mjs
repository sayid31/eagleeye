/**
 * cctvSourceCatalog.mjs — assembles, de-duplicates, caps and caches the merged CCTV source list
 * (bundled file, env, local Indonesia pack, live open-data packs). One shared refresh at a
 * time; a fully-empty refresh serves the previous catalog instead of blanking the layer. Node-only.
 */

import fs from 'node:fs';
import path from 'node:path';
import { normalizeSourceItem } from './cctvSourceNormalize.mjs';
import { readLocalPack, describeLocalPack, resolveLocalPackPath } from './cctvLocalPack.mjs';
import { catalogCachePath, catalogFingerprint } from './cctvCatalogDiskCache.mjs';
import { createCctvCatalogStore } from './cctvCatalogStore.mjs';
import { loadAustinSourcesFromOpenData, loadCaltransSourcesFromOpenData, loadTflSourcesFromOpenData } from './cctvOpenDataSources.mjs';

// Config-file paths below were resolved against vite.config.js's own
// module-relative `__dirname` (the repo root, since vite.config.js lives
// there). This module now runs from src/data/, so `process.cwd()` — the repo
// root the dev server is always launched from — is used instead, matching
// the sibling proxy modules' precedent (e.g. celestrakProxy.mjs's cache dir).
const __dirname = process.cwd();

// ---------------------------------------------------------------------------
// CCTV proxy constants and source cache state
// ---------------------------------------------------------------------------
/** Path to the optional static CCTV source list (JSON array). */
const DEFAULT_CCTV_SOURCE_FILE = 'config/cctv_sources.austin.json';

/** Global cap on total CCTV sources served by the proxy. Also the hard clamp for
 * CCTV_MAX_SOURCES and the size of the per-camera health map. */
export const DEFAULT_CCTV_MAX_SOURCES = 4000;

/** Camera CATALOGS change rarely; 15 min keeps multi-megabyte upstream list refetches (Austin rows.json + 4 Caltrans districts + TfL) infrequent. Past it the stale catalog is still served while one background rebuild runs. Frames are fetched per-request and are unaffected. */
const CCTV_SOURCE_CACHE_MS = 15 * 60 * 1000;

/**
 * Load CCTV sources from a local JSON file (CCTV_SOURCES_FILE env or default).
 *
 * @returns {Array<object>} Array of raw source objects, or [] on error.
 */
function loadSourcesFromFile() {
  const sourceFile = process.env.CCTV_SOURCES_FILE || DEFAULT_CCTV_SOURCE_FILE;
  const resolved = path.isAbsolute(sourceFile)
    ? sourceFile
    : path.resolve(__dirname, sourceFile);
  try {
    if (!fs.existsSync(resolved)) return [];
    const raw = fs.readFileSync(resolved, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (error) {
    console.warn('[CCTV] failed to read source file:', resolved, error?.message || error);
    return [];
  }
}

/**
 * Load CCTV sources from the CCTV_SOURCES_JSON env variable (inline JSON).
 *
 * @returns {Array<object>} Array of raw source objects, or [] if unset/invalid.
 */
function loadSourcesFromEnv() {
  const raw = process.env.CCTV_SOURCES_JSON;
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/** Last logged state of the local Indonesia pack, so a 15-min refresh does not repeat the warning. */
let _indonesiaPackNotice = '';

/**
 * UNOFFICIAL SOURCE PACK — internal demo only, NOT for public/commercial
 * deployment. Indonesian city cameras whose stream URLs were found by manual
 * browser network inspection of public city-government CCTV portals; there is
 * no formal data-sharing agreement with any of them (DATA_SOURCES.md).
 *
 * The list is a local, untracked file (`.gev-data/cctv/indonesia_unofficial.json`
 * or CCTV_INDONESIA_UNOFFICIAL_FILE, read by cctvLocalPack.mjs), so a checkout
 * without it simply offers no Indonesian cameras. A missing or unreadable file
 * is logged once per state change at `warn`, without any of its contents.
 *
 * Deliberately independent of loadSourcesFromFile()/CCTV_SOURCES_FILE so it
 * can never flip `needsLiveSources` off and silently disable the
 * Austin/Caltrans/TfL live open-data packs in refreshCctvSources().
 *
 * Revocation levers (either is sufficient): set CCTV_INDONESIA_UNOFFICIAL_ENABLED=0,
 * or delete the local file.
 *
 * @returns {Array<object>} Array of raw source objects, or [] if disabled/missing/invalid.
 */
function loadIndonesiaUnofficialSources() {
  const pack = readLocalPack('indonesia');
  const notice = pack.status === 'absent' || pack.status === 'invalid' ? `${pack.status}:${pack.file}` : '';
  if (notice && notice !== _indonesiaPackNotice) {
    console.warn(`[CCTV] ${describeLocalPack(pack)}; the Indonesian cameras are not offered.`);
  }
  _indonesiaPackNotice = notice;
  return pack.rows;
}

/** Absolute path of the configured static source file. */
function sourceFilePath() {
  const sourceFile = process.env.CCTV_SOURCES_FILE || DEFAULT_CCTV_SOURCE_FILE;
  return path.isAbsolute(sourceFile) ? sourceFile : path.resolve(__dirname, sourceFile);
}

/**
 * Shared catalog store: memory + stale-while-revalidate + the 0600 disk copy
 * under `.gev-cache/` (cctvCatalogStore.mjs). Paths are read per call so a
 * later `process.chdir` into the app root is honored.
 */
const _catalogStore = createCctvCatalogStore({
  build: buildCctvSources,
  fingerprint: () => catalogFingerprint({
    files: [sourceFilePath(), resolveLocalPackPath('indonesia')],
  }),
  cacheFile: () => catalogCachePath(),
  ttlMs: CCTV_SOURCE_CACHE_MS,
});

/**
 * The merged CCTV source list (Austin/Caltrans/TfL open data, file, env,
 * local pack), deduplicated and capped. Served from memory or the disk copy
 * whenever one exists for the current configuration; only a cold start with
 * no valid copy, or a configuration change, waits for a rebuild.
 *
 * @returns {Promise<Array<object>>} Deduplicated, capped source list.
 */
export function getCctvSources() {
  return _catalogStore.getSources();
}

/**
 * Assemble the merged CCTV source list from file/env + live packs. Always
 * resolves (loaders self-catch to []); the store keeps a good prior catalog
 * when this comes back empty.
 *
 * @returns {Promise<Array<object>>} Deduplicated, capped source list.
 */
async function buildCctvSources() {
  const fromFile = loadSourcesFromFile();
  const fromEnv = loadSourcesFromEnv();
  // UNOFFICIAL — internal demo only; always loaded independent of the
  // needsLiveSources gate below so it never disables the Austin/Caltrans/TfL
  // live packs. See loadIndonesiaUnofficialSources() for revocation levers.
  const fromIndonesiaUnofficial = loadIndonesiaUnofficialSources();

  const forceAustin = String(process.env.CCTV_FORCE_AUSTIN || '').trim() === '1';
  const preferAustin = String(process.env.CCTV_PREFER_AUSTIN || '1').trim() !== '0';
  // Live open-data packs (Austin + Caltrans + TfL) load unless a file/env pack
  // is configured and live packs aren't forced — same gate that governed the
  // Austin-only fetch, now governing all three. Each pack fails independently.
  const needsLiveSources = forceAustin || ((fromFile.length + fromEnv.length) === 0 && preferAustin);
  const tflEnabled = String(process.env.CCTV_TFL_ENABLED || '1').trim() !== '0';

  let fromAustin = [];
  let fromCaltrans = [];
  let fromTfl = [];
  if (needsLiveSources) {
    const [austinResult, caltransResult, tflResult] = await Promise.allSettled([
      loadAustinSourcesFromOpenData(),
      loadCaltransSourcesFromOpenData(),
      tflEnabled ? loadTflSourcesFromOpenData() : Promise.resolve([]),
    ]);
    fromAustin = austinResult.status === 'fulfilled' ? austinResult.value : [];
    fromCaltrans = caltransResult.status === 'fulfilled' ? caltransResult.value : [];
    fromTfl = tflResult.status === 'fulfilled' ? tflResult.value : [];
  }
  // Live sources first so file/env overrides win on duplicate IDs (Map last-write).
  const merged = [...fromAustin, ...fromCaltrans, ...fromTfl, ...fromFile, ...fromEnv, ...fromIndonesiaUnofficial];

  // Deduplicate by camera ID (last-write wins because of Map.set)
  const byId = new Map();
  for (const item of merged) {
    if (!item || typeof item !== 'object') continue;
    const normalized = normalizeSourceItem(item);
    if (!normalized.id) continue;
    byId.set(normalized.id, normalized);
  }

  const mergedSources = Array.from(byId.values());
  const maxRaw = Number(process.env.CCTV_MAX_SOURCES || DEFAULT_CCTV_MAX_SOURCES);
  const maxCount = Number.isFinite(maxRaw) ? Math.max(8, Math.min(DEFAULT_CCTV_MAX_SOURCES, Math.floor(maxRaw))) : DEFAULT_CCTV_MAX_SOURCES;
  if (mergedSources.length > maxCount) {
    console.warn(`[CCTV] source catalog ${mergedSources.length} exceeds cap ${maxCount}; keeping the first ${maxCount} (raise CCTV_MAX_SOURCES or lower a per-pack cap to change which).`);
  }
  return mergedSources.length > maxCount ? mergedSources.slice(0, maxCount) : mergedSources;
}
