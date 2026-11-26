// src/server/binaryEmbedded.test.mjs — the binary bootstrap's reads of the
// embedded blobs, with a fake blob list standing in for `Bun.embeddedFiles`.
// The certificates are not parsed here (intermediateCaTrust has its own tests).
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { binaryAppVersion, createAssetSource, embeddedFiles, hasEmbeddedDist, installEmbeddedCaTrust } from './binaryEmbedded.mjs';

const ROOT = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'gev-binary-embedded-')));
after(() => fs.rmSync(ROOT, { recursive: true, force: true }));

const blob = (name) => ({ name, text: async () => `blob ${name}` });

test('hasEmbeddedDist is true only when a dist/ blob is present', () => {
  assert.equal(hasEmbeddedDist([blob('ca/a.crt'), blob('dist/index.html')]), true);
  assert.equal(hasEmbeddedDist([blob('ca/a.crt'), blob('distribution.txt')]), false);
  assert.equal(hasEmbeddedDist([]), false);
});

test('embeddedFiles is empty outside a compiled binary', () => {
  assert.deepEqual(embeddedFiles(), []);
});

test('a compiled binary reports its bundled version over the root package.json', () => {
  fs.writeFileSync(path.join(ROOT, 'package.json'), JSON.stringify({ version: '0.0.0-checkout' }));
  assert.equal(binaryAppVersion({ appRoot: ROOT, compiled: true, bundledVersion: '9.9.9-bundled' }), '9.9.9-bundled');
});

test('unbundled, the root package.json wins; no package.json falls back to the bundled version', () => {
  fs.writeFileSync(path.join(ROOT, 'package.json'), JSON.stringify({ version: '0.0.0-checkout' }));
  assert.equal(binaryAppVersion({ appRoot: ROOT, compiled: false, bundledVersion: '9.9.9-bundled' }), '0.0.0-checkout');
  const bare = fs.mkdtempSync(path.join(ROOT, 'bare-'));
  assert.equal(binaryAppVersion({ appRoot: bare, compiled: false, bundledVersion: '9.9.9-bundled' }), '9.9.9-bundled');
});

test('an unreadable root package.json is a real fault, not a silent fallback', () => {
  const broken = fs.mkdtempSync(path.join(ROOT, 'broken-'));
  fs.writeFileSync(path.join(broken, 'package.json'), '{ not json');
  assert.throws(() => binaryAppVersion({ appRoot: broken, compiled: false, bundledVersion: '9.9.9' }), /Failed to read the app version/);
});

test('installEmbeddedCaTrust installs nothing without ca/*.crt blobs', async () => {
  assert.equal(await installEmbeddedCaTrust([blob('dist/index.html'), blob('ca/nested/x.crt'), blob('ca/readme.txt')]), 0);
});

test('createAssetSource reads <root>/dist from disk when not compiled', async () => {
  fs.mkdirSync(path.join(ROOT, 'dist'), { recursive: true });
  fs.writeFileSync(path.join(ROOT, 'dist', 'login.html'), '<html>login</html>');
  const source = await createAssetSource(ROOT, false);
  const file = await source.get('login.html');
  assert.equal(Buffer.from(file.bytes).toString(), '<html>login</html>');
});
