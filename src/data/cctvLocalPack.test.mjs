import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, copyFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CCTV_LOCAL_PACK_DIR, describeLocalPack, readLocalPack, resolveLocalPackPath } from './cctvLocalPack.mjs';
import { isAllowedRelOrigin } from '../server/hlsManifestProxy.mjs';

const FIXTURE = fileURLToPath(new URL('./fixtures/cctv-indonesia-pack.sample.json', import.meta.url));

function scratchRoot(t) {
  const root = mkdtempSync(path.join(tmpdir(), 'gev-cctv-pack-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  return root;
}

function installFixture(root) {
  const dir = path.join(root, CCTV_LOCAL_PACK_DIR);
  mkdirSync(dir, { recursive: true });
  copyFileSync(FIXTURE, path.join(dir, 'indonesia_unofficial.json'));
}

test('the default path is .gev-data/cctv/indonesia_unofficial.json under the repo root', () => {
  assert.equal(resolveLocalPackPath('indonesia', { env: {}, cwd: '/repo' }), path.resolve('/repo/.gev-data/cctv/indonesia_unofficial.json'));
});

test('CCTV_INDONESIA_UNOFFICIAL_FILE overrides the path, relative to the repo root or absolute', (t) => {
  const root = scratchRoot(t);
  writeFileSync(path.join(root, 'elsewhere.json'), '[{"id":"x"}]');
  const relative = readLocalPack('indonesia', { env: { CCTV_INDONESIA_UNOFFICIAL_FILE: 'elsewhere.json' }, cwd: root });
  assert.equal(relative.status, 'loaded');
  assert.equal(relative.file, path.join(root, 'elsewhere.json'));
  assert.deepEqual(relative.rows, [{ id: 'x' }]);
  const absolute = readLocalPack('indonesia', { env: { CCTV_INDONESIA_UNOFFICIAL_FILE: path.join(root, 'elsewhere.json') }, cwd: '/nowhere' });
  assert.equal(absolute.status, 'loaded');
});

test('an absent pack is reported as not installed with its path and no rows', (t) => {
  const root = scratchRoot(t);
  const pack = readLocalPack('indonesia', { env: {}, cwd: root });
  assert.equal(pack.status, 'absent');
  assert.deepEqual(pack.rows, []);
  assert.equal(describeLocalPack(pack, { cwd: root }), 'Indonesia CCTV pack: not installed (path .gev-data/cctv/indonesia_unofficial.json)');
});

test('an installed pack is described by camera count only, never by its contents', (t) => {
  const root = scratchRoot(t);
  installFixture(root);
  const pack = readLocalPack('indonesia', { env: {}, cwd: root });
  assert.equal(pack.status, 'loaded');
  const line = describeLocalPack(pack, { cwd: root });
  assert.equal(line, `Indonesia CCTV pack: installed (${pack.rows.length} cameras, path .gev-data/cctv/indonesia_unofficial.json)`);
  assert.doesNotMatch(line, /example\.test|https?:/);
});

test('a broken pack is rejected without echoing file contents', (t) => {
  const root = scratchRoot(t);
  const file = path.join(root, 'bad.json');
  writeFileSync(file, '[{"url":"https://cctv.example.test/secret.m3u8"');
  const bad = readLocalPack('indonesia', { env: { CCTV_INDONESIA_UNOFFICIAL_FILE: file }, cwd: root });
  assert.equal(bad.status, 'invalid');
  assert.deepEqual(bad.rows, []);
  assert.doesNotMatch(describeLocalPack(bad, { cwd: root }), /secret|example\.test/);
  writeFileSync(file, '{"sources":[]}');
  assert.match(describeLocalPack(readLocalPack('indonesia', { env: { CCTV_INDONESIA_UNOFFICIAL_FILE: file }, cwd: root })), /not a JSON array/);
});

test('CCTV_INDONESIA_UNOFFICIAL_ENABLED=0 skips the file entirely', (t) => {
  const root = scratchRoot(t);
  installFixture(root);
  const pack = readLocalPack('indonesia', { env: { CCTV_INDONESIA_UNOFFICIAL_ENABLED: '0' }, cwd: root });
  assert.equal(pack.status, 'disabled');
  assert.deepEqual(pack.rows, []);
});

/** Run the catalog in a fresh module instance against a scratch repo root, live packs off. */
async function loadCatalog(t, root, env = {}) {
  const saved = { cwd: process.cwd(), env: { ...process.env }, warn: console.warn };
  const warnings = [];
  process.chdir(root);
  Object.assign(process.env, { CCTV_PREFER_AUSTIN: '0', CCTV_SOURCES_FILE: 'missing.json', ...env });
  delete process.env.CCTV_SOURCES_JSON;
  delete process.env.CCTV_FORCE_AUSTIN;
  if (!env.CCTV_INDONESIA_UNOFFICIAL_FILE) delete process.env.CCTV_INDONESIA_UNOFFICIAL_FILE;
  if (!env.CCTV_INDONESIA_UNOFFICIAL_ENABLED) delete process.env.CCTV_INDONESIA_UNOFFICIAL_ENABLED;
  console.warn = (...args) => warnings.push(args.join(' '));
  t.after(() => {
    process.chdir(saved.cwd);
    for (const key of Object.keys(process.env)) if (!(key in saved.env)) delete process.env[key];
    Object.assign(process.env, saved.env);
    console.warn = saved.warn;
  });
  const catalog = await import(`./cctvSourceCatalog.mjs?case=${Math.random()}`);
  return { sources: await catalog.getCctvSources(), warnings };
}

test('catalog without the pack: no Indonesian cameras and one warn line that names the path, not any URL', async (t) => {
  const root = scratchRoot(t);
  const { sources, warnings } = await loadCatalog(t, root);
  assert.deepEqual(sources, []);
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /^\[CCTV\] Indonesia CCTV pack: not installed \(path \.gev-data\/cctv\/indonesia_unofficial\.json\); the Indonesian cameras are not offered\.$/);
});

test('catalog with the pack: the proxy allowlist is exactly the hosts of the loaded rows', async (t) => {
  const root = scratchRoot(t);
  installFixture(root);
  const { sources, warnings } = await loadCatalog(t, root);
  assert.deepEqual(warnings, []);
  const byId = new Map(sources.map((source) => [source.id, source]));
  assert.equal(byId.size, 6);
  // The media/frame/HLS routes resolve a camera id to this server-side url and only ever
  // fetch it or a same-origin sibling (isAllowedRelOrigin); ids outside the pack resolve to nothing.
  const source = byId.get('alpha-atcs-simpang-satu');
  assert.equal(source.url, 'https://cctv-alpha.example.test/stream/SIMPANG1/index.m3u8');
  assert.equal(isAllowedRelOrigin('https://cctv-alpha.example.test/stream/SIMPANG1/seg1.ts', source.url), true);
  assert.equal(isAllowedRelOrigin('https://cctv-beta.example.test:8086/camera/Tiga.flv', source.url), false);
  assert.equal(byId.has('not-in-the-pack'), false);
});

test('catalog honours the env override path', async (t) => {
  const root = scratchRoot(t);
  const file = path.join(root, 'custom-pack.json');
  copyFileSync(FIXTURE, file);
  const { sources, warnings } = await loadCatalog(t, root, { CCTV_INDONESIA_UNOFFICIAL_FILE: file });
  assert.deepEqual(warnings, []);
  assert.equal(sources.length, 6);
});
