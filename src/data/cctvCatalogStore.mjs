/**
 * cctvCatalogStore.mjs — caching policy for the CCTV source catalog: memory,
 * stale-while-revalidate, and the on-disk copy (cctvCatalogDiskCache.mjs).
 * Node-only.
 *
 * - Warm: a fresh in-memory catalog is returned as is.
 * - Stale (past the TTL): the stale catalog is returned at once and ONE
 *   background rebuild starts — no request waits on the live feeds again.
 * - Cold start: a disk copy built from the same configuration is served at
 *   once, and a background rebuild replaces it.
 * - Configuration changed (fingerprint differs: a CCTV setting, the source
 *   file or the local pack): memory and disk copies are invalid, so the
 *   request waits for a rebuild.
 * - A rebuild that comes back empty keeps a good catalog (upstream outage);
 *   an empty catalog is never written to disk.
 *
 * Log lines carry counts and the cache path only, never a row or URL.
 */

import fs from 'node:fs';
import { readCatalogCache, writeCatalogCache } from './cctvCatalogDiskCache.mjs';

/**
 * Creates a catalog store.
 * @param {object} deps
 * @param {() => Promise<object[]>} deps.build Assembles the catalog (never rejects in production).
 * @param {() => string} deps.fingerprint Current configuration fingerprint.
 * @param {() => string} deps.cacheFile Absolute path of the disk copy.
 * @param {number} deps.ttlMs Freshness window of a built catalog.
 * @param {() => number} [deps.now]
 * @param {typeof fs} [deps.fsImpl]
 * @param {{log: Function, warn: Function}} [deps.logger]
 * @returns {{ getSources: () => Promise<object[]>, whenIdle: () => Promise<void> }}
 */
export function createCctvCatalogStore({
  build, fingerprint, cacheFile, ttlMs, now = Date.now, fsImpl = fs, logger = console,
}) {
  let sources = [];
  let builtAt = 0;
  let builtFor = null;
  let inflight = null;
  let diskCheckedFor = null;

  const persist = (fp, list, at) => {
    try {
      writeCatalogCache({ file: cacheFile(), fingerprint: fp, sources: list, builtAt: at, fsImpl });
    } catch (err) {
      logger.warn(`[CCTV] ${err.message}; the next cold start rebuilds from the feeds.`);
    }
  };

  /** One shared rebuild at a time (a burst of requests shares it). */
  const refresh = () => {
    if (inflight) return inflight;
    inflight = (async () => {
      const fp = fingerprint();
      let built = [];
      try {
        built = await build();
      } catch (err) {
        logger.warn(`[CCTV] catalog rebuild failed: ${err?.message || err}`);
      }
      const sameConfig = builtFor === fp;
      if (built.length > 0 || !sources.length || !sameConfig) {
        sources = built;
        builtFor = fp;
        builtAt = now();
        if (built.length) persist(fp, built, builtAt);
      } else {
        // Every source came back empty but a good catalog for this
        // configuration exists: keep serving it and wait one TTL to retry.
        logger.warn(`[CCTV] source refresh returned empty; serving ${sources.length} stale cameras`);
        builtAt = now();
      }
      return sources;
    })().finally(() => { inflight = null; });
    return inflight;
  };

  /** Starts a background rebuild; its outcome is logged inside refresh(). */
  const revalidate = () => { void refresh(); };

  return {
    async getSources() {
      const fp = fingerprint();
      if (sources.length && builtFor === fp) {
        if (now() - builtAt > ttlMs) revalidate();
        return sources;
      }
      if (builtFor !== null && builtFor !== fp) {
        // Configuration changed under a live catalog: it no longer describes
        // the configured sources, so this request waits for the rebuild.
        sources = [];
        builtFor = null;
      }
      if (diskCheckedFor !== fp) {
        diskCheckedFor = fp;
        const disk = readCatalogCache({ file: cacheFile(), fingerprint: fp, fsImpl });
        if (disk.status === 'hit' && disk.sources.length) {
          sources = disk.sources;
          builtFor = fp;
          builtAt = 0; // always stale: revalidate now
          logger.log(`[CCTV] serving ${sources.length} cameras from the disk catalog; refreshing in the background`);
          revalidate();
          return sources;
        }
      }
      return refresh();
    },
    /** Resolves once no rebuild is in flight (tests, shutdown). */
    async whenIdle() {
      while (inflight) await inflight.catch(() => {}); // outcome already logged by refresh()
    },
  };
}
