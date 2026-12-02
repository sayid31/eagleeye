// src/data/cctvCatalogStore.test.mjs — CCTV catalog disk copy, stale-while-
// revalidate, invalidation, file mode, and log hygiene.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createCctvCatalogStore } from './cctvCatalogStore.mjs';
import {
  CCTV_CATALOG_CACHE_FILE,
  catalogCachePath,
  catalogFingerprint,
  readCatalogCache,
  writeCatalogCache,
} from './cctvCatalogDiskCache.mjs';
import { devServerFsDeny } from '../server/devServerExposure.mjs';
import { diskAssetSource } from '../server/assetSource.mjs';
import { isPublicAsset } from '../auth/assetAllowlist.mjs';

// test-only rows: stream URLs on reserved example hosts.
const row = (id) => ({ id, name: `Cam ${id}`, lat: -8.65, lon: 115.22, url: `https://cam-${id}.example.test/live/index.m3u8` });
const CATALOG = [row('a'), row('b'), row('c')];

function scratch(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gev-cctv-catalog-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

/** Logger capturing every line; asserts below check no URL ever appears. */
function captureLogger() {
  const lines = [];
  return { lines, log: (...a) => lines.push(a.join(' ')), warn: (...a) => lines.push(a.join(' ')) };
}

/** A build the test releases by hand, counting calls. */
function controlledBuild() {
  const ctl = { calls: 0, release: null };
  ctl.build = () => {
    ctl.calls += 1;
    return new Promise((resolve) => { ctl.release = resolve; });
  };
  return ctl;
}

test('cold start with a disk copy serves it without waiting for upstream, then revalidates once', async (t) => {
  const dir = scratch(t);
  const file = path.join(dir, CCTV_CATALOG_CACHE_FILE);
  writeCatalogCache({ file, fingerprint: 'fp-1', sources: CATALOG, builtAt: 1 });
  const ctl = controlledBuild();
  const logger = captureLogger();
  const store = createCctvCatalogStore({
    build: ctl.build, fingerprint: () => 'fp-1', cacheFile: () => file, ttlMs: 60_000, logger,
  });

  const served = await store.getSources(); // the build never resolved — this must not wait on it
  assert.deepEqual(served.map((s) => s.id), ['a', 'b', 'c']);
  assert.equal(ctl.calls, 1, 'one background rebuild started');
  await store.getSources();
  assert.equal(ctl.calls, 1, 'a request during the rebuild shares it');

  ctl.release([row('a'), row('d')]);
  await store.whenIdle();
  assert.deepEqual((await store.getSources()).map((s) => s.id), ['a', 'd'], 'the rebuild replaces the disk copy');
  assert.deepEqual(readCatalogCache({ file, fingerprint: 'fp-1' }).sources.map((s) => s.id), ['a', 'd']);
  assert.ok(logger.lines.every((l) => !/example\.test|https?:\/\//.test(l)), 'no stream URL in any log line');
});

test('no disk copy: the first request waits for the build and persists it 0600', async (t) => {
  const dir = scratch(t);
  const file = path.join(dir, '.gev-cache', CCTV_CATALOG_CACHE_FILE);
  const store = createCctvCatalogStore({
    build: async () => CATALOG, fingerprint: () => 'fp-1', cacheFile: () => file, ttlMs: 60_000, logger: captureLogger(),
  });
  assert.equal((await store.getSources()).length, 3);
  assert.equal(fs.statSync(file).mode & 0o777, 0o600);
  assert.equal(readCatalogCache({ file, fingerprint: 'fp-1' }).status, 'hit');
});

test('file mode is 0600 even under a permissive umask and over an existing 0644 file', (t) => {
  const dir = scratch(t);
  const file = path.join(dir, CCTV_CATALOG_CACHE_FILE);
  fs.writeFileSync(file, '{}', { mode: 0o644 });
  const previous = process.umask(0o000);
  try {
    writeCatalogCache({ file, fingerprint: 'fp', sources: CATALOG });
  } finally {
    process.umask(previous);
  }
  assert.equal(fs.statSync(file).mode & 0o777, 0o600);
  assert.deepEqual(fs.readdirSync(dir), [CCTV_CATALOG_CACHE_FILE], 'no temp file left behind');
});

test('a pack change invalidates: the fingerprint moves and the old copy is not served', async (t) => {
  const dir = scratch(t);
  const pack = path.join(dir, 'pack.json');
  fs.writeFileSync(pack, JSON.stringify([row('a')]));
  const fp = () => catalogFingerprint({ env: {}, files: [pack] });
  const before = fp();
  const file = path.join(dir, CCTV_CATALOG_CACHE_FILE);
  writeCatalogCache({ file, fingerprint: before, sources: CATALOG });

  fs.writeFileSync(pack, JSON.stringify([row('a'), row('z')])); // size changes
  const after = fp();
  assert.notEqual(after, before);
  assert.equal(readCatalogCache({ file, fingerprint: after }).status, 'stale-config');

  const ctl = controlledBuild();
  const store = createCctvCatalogStore({ build: ctl.build, fingerprint: fp, cacheFile: () => file, ttlMs: 60_000, logger: captureLogger() });
  let settled = false;
  const pending = store.getSources().then((s) => { settled = true; return s; });
  await new Promise((r) => setImmediate(r));
  assert.equal(settled, false, 'an invalid copy is not served; the request waits for the rebuild');
  ctl.release([row('z')]);
  assert.deepEqual((await pending).map((s) => s.id), ['z']);
});

test('a live catalog is dropped when the configuration changes under it', async () => {
  let fp = 'fp-1';
  let next = CATALOG;
  const store = createCctvCatalogStore({
    build: async () => next, fingerprint: () => fp, cacheFile: () => path.join(os.tmpdir(), 'unused-never-written', 'x.json'),
    ttlMs: 60_000, logger: captureLogger(), fsImpl: { ...fs, readFileSync: () => { throw Object.assign(new Error('absent'), { code: 'ENOENT' }); }, mkdirSync() {}, writeFileSync() {}, chmodSync() {}, renameSync() {} },
  });
  assert.equal((await store.getSources()).length, 3);
  fp = 'fp-2';
  next = [row('only')];
  assert.deepEqual((await store.getSources()).map((s) => s.id), ['only']);
});

test('env settings are hashed, never stored raw', (t) => {
  const dir = scratch(t);
  const file = path.join(dir, CCTV_CATALOG_CACHE_FILE);
  const env = { CCTV_SOURCES_JSON: '[{"url":"https://inline.example.test/s.m3u8"}]' };
  const fingerprint = catalogFingerprint({ env, files: [] });
  assert.notEqual(fingerprint, catalogFingerprint({ env: {}, files: [] }));
  writeCatalogCache({ file, fingerprint, sources: [] });
  assert.doesNotMatch(fs.readFileSync(file, 'utf8'), /inline\.example\.test/);
});

test('stale past the TTL: served at once while one background rebuild runs', async () => {
  let clock = 0;
  const ctl = controlledBuild();
  const noDisk = { ...fs, readFileSync: () => { throw new Error('absent'); }, mkdirSync() {}, writeFileSync() {}, chmodSync() {}, renameSync() {} };
  const store = createCctvCatalogStore({ build: ctl.build, fingerprint: () => 'fp', cacheFile: () => '/x', ttlMs: 1000, now: () => clock, fsImpl: noDisk, logger: captureLogger() });
  const first = store.getSources();
  ctl.release(CATALOG);
  assert.equal((await first).length, 3);
  clock = 5000;
  assert.equal((await store.getSources()).length, 3, 'stale catalog served without waiting');
  assert.equal(ctl.calls, 2);
  ctl.release([]); // outage: empty rebuild keeps the good catalog
  await store.whenIdle();
  assert.equal((await store.getSources()).length, 3);
});

test('a write failure is logged with the path only and the catalog is still served', async () => {
  const logger = captureLogger();
  const failing = { ...fs, readFileSync: () => { throw new Error('absent'); }, mkdirSync() {}, writeFileSync() { throw Object.assign(new Error('nope'), { code: 'EACCES' }); }, chmodSync() {}, renameSync() {}, rmSync() {} };
  const store = createCctvCatalogStore({ build: async () => CATALOG, fingerprint: () => 'fp', cacheFile: () => '/ro/cctv-catalog.json', ttlMs: 1000, fsImpl: failing, logger });
  assert.equal((await store.getSources()).length, 3);
  assert.equal(logger.lines.length, 1);
  assert.match(logger.lines[0], /^\[CCTV\] Failed to write the CCTV catalog cache \/ro\/cctv-catalog\.json: EACCES/);
  assert.ok(logger.lines.every((l) => !/example\.test/.test(l)));
});

test('the copy lives under .gev-cache, which neither the dev server nor the binary serves', (t) => {
  const root = scratch(t);
  const file = catalogCachePath({ cwd: root });
  assert.equal(file, path.join(root, '.gev-cache', CCTV_CATALOG_CACHE_FILE));
  assert.ok(devServerFsDeny(root).includes('**/.gev-cache/**'), 'Vite fs.deny covers it');
  assert.equal(isPublicAsset('/.gev-cache/cctv-catalog.json', { mode: 'preview' }), false);
  assert.equal(isPublicAsset('/.gev-cache/cctv-catalog.json', { mode: 'dev' }), false);
});

test('the binary static source reads only dist/, never the app root cache', async (t) => {
  const root = scratch(t);
  fs.mkdirSync(path.join(root, 'dist'));
  fs.writeFileSync(path.join(root, 'dist', 'index.html'), '<!doctype html>');
  writeCatalogCache({ file: catalogCachePath({ cwd: root }), fingerprint: 'fp', sources: CATALOG });
  const source = diskAssetSource(path.join(root, 'dist'));
  assert.ok(await source.get('index.html'));
  assert.equal(await source.get('.gev-cache/cctv-catalog.json'), null);
  assert.equal(await source.get('../.gev-cache/cctv-catalog.json'), null);
});
