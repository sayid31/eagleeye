import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { resolveAppRoot, runtimeCacheDir } from './runtimeRoot.mjs';

const CWD = path.resolve('/srv/work'); // test-only
const ARGV = ['/usr/local/bin/eagleeye', '/$bunfs/root/eagleeye']; // test-only

test('resolveAppRoot: --root beats GEV_HOME, which beats cwd', () => {
  const env = { GEV_HOME: '/opt/gev-home' };
  assert.equal(resolveAppRoot({ env, argv: [...ARGV, '--root', '/data/app'], cwd: CWD }), path.resolve('/data/app'));
  assert.equal(resolveAppRoot({ env, argv: ARGV, cwd: CWD }), path.resolve('/opt/gev-home'));
  assert.equal(resolveAppRoot({ env: {}, argv: ARGV, cwd: CWD }), CWD);
});

test('resolveAppRoot: --root=<dir> form, relative values resolve against cwd and are normalized', () => {
  assert.equal(resolveAppRoot({ env: {}, argv: [...ARGV, '--root=data/app'], cwd: CWD }), path.join(CWD, 'data', 'app'));
  assert.equal(resolveAppRoot({ env: {}, argv: [...ARGV, '--root', '../other/./app/'], cwd: CWD }), path.resolve('/srv/other/app'));
  assert.equal(resolveAppRoot({ env: { GEV_HOME: 'home//gev/..' }, argv: ARGV, cwd: CWD }), path.join(CWD, 'home'));
});

test('resolveAppRoot: the last --root wins and other flags are ignored', () => {
  const argv = [...ARGV, '--port', '4173', '--root', '/a', '--root=/b'];
  assert.equal(resolveAppRoot({ env: {}, argv, cwd: CWD }), path.resolve('/b'));
});

test('resolveAppRoot: an empty or blank GEV_HOME counts as absent', () => {
  assert.equal(resolveAppRoot({ env: { GEV_HOME: '' }, argv: ARGV, cwd: CWD }), CWD);
  assert.equal(resolveAppRoot({ env: { GEV_HOME: '   ' }, argv: ARGV, cwd: CWD }), CWD);
});

test('resolveAppRoot: --root without a directory throws instead of falling back silently', () => {
  assert.throws(() => resolveAppRoot({ env: {}, argv: [...ARGV, '--root'], cwd: CWD }), /--root needs a directory/);
  assert.throws(() => resolveAppRoot({ env: {}, argv: [...ARGV, '--root', '--port'], cwd: CWD }), /--root needs a directory/);
  assert.throws(() => resolveAppRoot({ env: {}, argv: [...ARGV, '--root='], cwd: CWD }), /--root= needs a directory/);
});

test('resolveAppRoot: defaults read the real process cwd', () => {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'gev-root-')));
  const previous = process.cwd();
  try {
    process.chdir(dir);
    assert.equal(resolveAppRoot({ env: {}, argv: ARGV }), dir);
  } finally {
    process.chdir(previous);
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('runtimeCacheDir: <cwd>/.gev-cache, read at call time', () => {
  assert.equal(runtimeCacheDir({ cwd: CWD }), path.join(CWD, '.gev-cache'));
  assert.equal(runtimeCacheDir({ cwd: 'relative' }), path.resolve('relative', '.gev-cache'));
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'gev-cache-dir-')));
  const previous = process.cwd();
  try {
    process.chdir(dir);
    assert.equal(runtimeCacheDir(), path.join(dir, '.gev-cache'));
  } finally {
    process.chdir(previous);
    fs.rmSync(dir, { recursive: true, force: true });
  }
  assert.equal(runtimeCacheDir(), path.join(previous, '.gev-cache'));
});
