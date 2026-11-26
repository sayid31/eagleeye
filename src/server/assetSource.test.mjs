import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { contentEtag, diskAssetSource, embeddedAssetSource } from './assetSource.mjs';

const text = (bytes) => new TextDecoder().decode(bytes);

/** A temp tree: `<tmp>/dist/...` plus a sibling `<tmp>/secret.txt` outside dist. */
function makeFixture(t) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gev-asset-source-'));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const dist = path.join(tmp, 'dist');
  fs.mkdirSync(path.join(dist, 'cesium', 'Workers'), { recursive: true });
  fs.writeFileSync(path.join(dist, 'index.html'), '<html><head></head></html>');
  fs.writeFileSync(path.join(dist, 'cesium', 'Workers', 'a b.js'), 'worker();');
  fs.writeFileSync(path.join(tmp, 'secret.txt'), 'outside');
  return { tmp, dist };
}

test('disk source reads files by relative path, with or without a leading slash', async (t) => {
  const { dist } = makeFixture(t);
  const source = diskAssetSource(dist);

  const asset = await source.get('cesium/Workers/a b.js');
  assert.equal(text(asset.bytes), 'worker();');
  assert.equal(asset.size, 9);
  assert.equal(asset.etag, contentEtag(new TextEncoder().encode('worker();')));
  assert.equal(asset.type, undefined, 'the disk source leaves the type to the MIME table');

  assert.equal(text((await source.get('/index.html')).bytes), '<html><head></head></html>');
  assert.equal(await source.has('index.html'), true);
  assert.equal(await source.has('missing.js'), false);
  assert.equal(await source.get('missing.js'), null);
  assert.equal(await source.get('cesium'), null, 'a directory is not an asset');
  assert.equal(await source.get('index.html/x'), null, 'a path through a file is missing, not an error');
  assert.equal(await source.get(''), null);
  assert.equal(await source.get('index.html\0'), null);
});

test('disk source refuses ../ traversal and an absolute path outside dist', async (t) => {
  const { dist, tmp } = makeFixture(t);
  const source = diskAssetSource(dist);
  assert.equal(await source.get('../secret.txt'), null);
  assert.equal(await source.get('cesium/../../secret.txt'), null);
  assert.equal(await source.has('../secret.txt'), false);
  assert.equal(await source.get(path.join(tmp, 'secret.txt').replace(/^\/+/, '//')), null);
});

test('disk source refuses a symlink that escapes dist, and serves one that stays inside', async (t) => {
  const { dist, tmp } = makeFixture(t);
  fs.symlinkSync(path.join(tmp, 'secret.txt'), path.join(dist, 'leak.txt'));
  fs.symlinkSync(tmp, path.join(dist, 'up'));
  fs.symlinkSync(path.join(dist, 'index.html'), path.join(dist, 'alias.html'));
  const source = diskAssetSource(dist);

  assert.equal(await source.get('leak.txt'), null, 'file symlink out of dist');
  assert.equal(await source.get('up/secret.txt'), null, 'directory symlink out of dist');
  assert.equal(await source.has('leak.txt'), false);
  assert.equal(text((await source.get('alias.html')).bytes), '<html><head></head></html>');
});

test('disk source works when distDir itself is reached through a symlink', async (t) => {
  const { dist, tmp } = makeFixture(t);
  const link = path.join(tmp, 'dist-link');
  fs.symlinkSync(dist, link);
  assert.equal(text((await diskAssetSource(link).get('index.html')).bytes), '<html><head></head></html>');
});

test('disk ETag is stable, content-based, and follows a content change', async (t) => {
  const { dist } = makeFixture(t);
  const source = diskAssetSource(dist);
  const file = path.join(dist, 'cesium', 'Workers', 'a b.js');
  const first = (await source.get('cesium/Workers/a b.js')).etag;
  assert.match(first, /^"[0-9a-f]{32}"$/);
  assert.equal((await source.get('cesium/Workers/a b.js')).etag, first);

  fs.writeFileSync(path.join(dist, 'copy.js'), 'worker();');
  assert.equal((await source.get('copy.js')).etag, first, 'same bytes, same tag');

  fs.writeFileSync(file, 'worker(2);');
  const later = new Date(Date.now() + 5000);
  fs.utimesSync(file, later, later);
  assert.notEqual((await source.get('cesium/Workers/a b.js')).etag, first);
});

test('disk source reports an unreadable distDir with context', async () => {
  const missing = path.join(os.tmpdir(), `gev-missing-dist-${process.pid}-${Date.now()}`);
  await assert.rejects(diskAssetSource(missing).get('index.html'), /Asset directory .* is not readable/);
  assert.throws(() => diskAssetSource(''), /distDir is required/);
});

/** Fake `Bun.embeddedFiles` entries (File is a Blob with `.name`). */
function fakeBlobs() {
  return [
    new File(['console.log(1);'], 'dist/cesium/Cesium.js', { type: 'text/javascript;charset=utf-8' }),
    new File(['<html><head></head></html>'], 'dist/index.html', { type: 'text/html;charset=utf-8' }),
    new File([new Uint8Array([1, 2, 3])], 'dist/models/x.glb'),
    new File(['KEY=1'], 'dist/.env'),
    new File(['-----BEGIN CERTIFICATE-----'], 'ca/a.crt'),
  ];
}

test('embedded source keys blobs by URL path with the prefix stripped', async () => {
  const source = embeddedAssetSource({ embeddedFiles: fakeBlobs() });
  assert.equal(source.size, 4, 'blobs outside dist/ are not indexed');

  const js = await source.get('cesium/Cesium.js');
  assert.equal(text(js.bytes), 'console.log(1);');
  assert.equal(js.size, 15);
  assert.equal(js.type, 'text/javascript;charset=utf-8');
  assert.equal(js.etag, contentEtag(new TextEncoder().encode('console.log(1);')));

  const glb = await source.get('/models/x.glb');
  assert.deepEqual([...glb.bytes], [1, 2, 3]);
  assert.equal(glb.type, undefined, 'an empty blob type is left out');

  assert.equal(await source.has('index.html'), true);
  assert.equal(await source.has('ca/a.crt'), false);
  assert.equal(await source.get('dist/index.html'), null, 'the prefix is not part of the key');
  assert.equal(await source.get('../ca/a.crt'), null);
  assert.equal(await source.get('missing.js'), null);
});

test('embedded ETag is computed once per blob and is content-based', async () => {
  let reads = 0;
  const bytes = new TextEncoder().encode('same');
  const blob = { name: 'dist/a.js', size: 4, type: '', arrayBuffer: async () => { reads += 1; return bytes.slice().buffer; } };
  const twin = { name: 'dist/b.js', size: 4, type: '', arrayBuffer: async () => bytes.slice().buffer };
  const source = embeddedAssetSource({ embeddedFiles: [blob, twin] });

  const first = (await source.get('a.js')).etag;
  assert.equal((await source.get('a.js')).etag, first);
  assert.equal(reads, 2, 'bytes are read per request; only the tag is memoized');
  assert.equal((await source.get('b.js')).etag, first, 'equal content, equal tag');
});

test('embedded source honours a custom prefix and reports a failing blob read with the path', async () => {
  const broken = { name: 'pub/x.css', size: 1, type: '', arrayBuffer: async () => { throw new Error('boom'); } };
  const source = embeddedAssetSource({ embeddedFiles: [broken], prefix: 'pub/' });
  await assert.rejects(source.get('x.css'), /Failed to read embedded asset x\.css: boom/);
});

test('embedded source defaults to no files outside a Bun binary', async () => {
  const source = embeddedAssetSource();
  if (globalThis.Bun?.embeddedFiles?.length) return;
  assert.equal(source.size, 0);
  assert.equal(await source.get('index.html'), null);
});
