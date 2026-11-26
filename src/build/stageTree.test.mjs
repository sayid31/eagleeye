// src/build/stageTree.test.mjs — the staged-client checks of build:binary:
// dotfiles and symlinks refused with their paths, required files, hashes,
// SHA256SUMS text and sizes. Works in a temp folder only.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { REQUIRED_STAGE_FILES, auditStageTree, formatBytes, sha256OfFile, sha256SumsText, stageTreeProblems } from './stageTree.mjs';

const ROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'gev-stage-tree-'));
after(() => fs.rmSync(ROOT, { recursive: true, force: true }));

function writeTree(dir, files) {
  for (const [rel, body] of Object.entries(files)) {
    const file = path.join(dir, rel);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, body);
  }
}

test('a clean stage lists its files and has no problems', () => {
  const dir = path.join(ROOT, 'clean', 'dist');
  writeTree(dir, Object.fromEntries([...REQUIRED_STAGE_FILES, 'assets/app-abc.js'].map((rel) => [rel, `// ${rel}\n`])));
  const audit = auditStageTree(dir);
  assert.deepEqual(audit.files, [...REQUIRED_STAGE_FILES, 'assets/app-abc.js'].sort());
  assert.deepEqual(audit.dotfiles, []);
  assert.deepEqual(audit.symlinks, []);
  assert.deepEqual(stageTreeProblems(audit), []);
});

test('dotfiles, dot folders and symlinks are reported with their paths', () => {
  const dir = path.join(ROOT, 'dirty', 'dist');
  writeTree(dir, {
    'index.html': 'x',
    '.env': 'CESIUM_ION_TOKEN=test-stage-token\n', // test-only
    'assets/.hidden/app.js': 'x',
  });
  fs.symlinkSync(path.join(dir, 'index.html'), path.join(dir, 'link.html'));
  const audit = auditStageTree(dir);
  assert.deepEqual(audit.dotfiles, ['.env', 'assets/.hidden']);
  assert.deepEqual(audit.symlinks, ['link.html']);
  const problems = stageTreeProblems(audit);
  assert.equal(problems.length, 3);
  assert.match(problems[0], /^dotfiles would be embedded: \.env, assets\/\.hidden$/);
  assert.match(problems[1], /^symlinks would be skipped silently: link\.html$/);
  assert.match(problems[2], /^required files are missing: login\.html, landing\.html, admin\.html, cesium\/Cesium\.js$/);
  assert.ok(!problems.join('\n').includes('test-stage-token'), 'file contents are never echoed');
});

test('a missing stage fails with context', () => {
  assert.throws(() => auditStageTree(path.join(ROOT, 'nope')), /cannot read the staged folder .*nope: ENOENT/);
});

test('sha256OfFile matches crypto; SHA256SUMS is sha256sum-shaped and sorted', async () => {
  const file = path.join(ROOT, 'blob.bin');
  fs.writeFileSync(file, Buffer.alloc(200000, 7));
  assert.equal(await sha256OfFile(file), createHash('sha256').update(Buffer.alloc(200000, 7)).digest('hex'));
  await assert.rejects(sha256OfFile(path.join(ROOT, 'missing.bin')), /cannot hash .*missing\.bin: ENOENT/);
  assert.equal(
    sha256SumsText([{ path: 'bun-linux-x64/eagleeye', sha256: 'bb' }, { path: 'bun-darwin-x64/eagleeye', sha256: 'aa' }]),
    'aa  bun-darwin-x64/eagleeye\nbb  bun-linux-x64/eagleeye\n',
  );
});

test('formatBytes uses binary units', () => {
  assert.equal(formatBytes(512), '512 B');
  assert.equal(formatBytes(1536), '1.5 KiB');
  assert.equal(formatBytes(124 * 1024 * 1024), '124.0 MiB');
});
