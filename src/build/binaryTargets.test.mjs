// src/build/binaryTargets.test.mjs — target parsing, outfiles and the exact
// `bun build --compile` argument list of `bun run build:binary`.
import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  DEFAULT_TARGETS, binaryOutfile, compileArgs, hostTarget, parseBinaryTargets, targetPlatform, validTargetNames,
} from './binaryTargets.mjs';

test('no --target and --target all both mean the three default targets', () => {
  assert.deepEqual(DEFAULT_TARGETS, ['bun-darwin-x64', 'bun-linux-x64', 'bun-darwin-arm64']);
  assert.deepEqual(parseBinaryTargets([]), [...DEFAULT_TARGETS]);
  assert.deepEqual(parseBinaryTargets(['--target', 'all']), [...DEFAULT_TARGETS]);
  assert.deepEqual(parseBinaryTargets(['--target=all']), [...DEFAULT_TARGETS]);
});

test('short names map to full Bun targets; full names pass through', () => {
  assert.deepEqual(parseBinaryTargets(['--target', 'linux-x64']), ['bun-linux-x64']);
  assert.deepEqual(parseBinaryTargets(['--target', 'darwin-x64']), ['bun-darwin-x64']);
  assert.deepEqual(parseBinaryTargets(['--target', 'darwin-arm64']), ['bun-darwin-arm64']);
  assert.deepEqual(parseBinaryTargets(['--target', 'bun-linux-x64-musl']), ['bun-linux-x64-musl']);
  assert.deepEqual(parseBinaryTargets(['--target=bun-linux-x64-baseline']), ['bun-linux-x64-baseline']);
});

test('--target is repeatable and comma-separated, deduplicated in first-seen order', () => {
  assert.deepEqual(
    parseBinaryTargets(['--target', 'linux-x64,darwin-arm64', '--target=bun-linux-x64', '--target', 'darwin-x64']),
    ['bun-linux-x64', 'bun-darwin-arm64', 'bun-darwin-x64'],
  );
  assert.deepEqual(parseBinaryTargets(['--target', 'darwin-arm64', '--target', 'all']), ['bun-darwin-arm64', 'bun-darwin-x64', 'bun-linux-x64']);
});

test('unrelated arguments (and a bare --) are ignored', () => {
  assert.deepEqual(parseBinaryTargets(['--', '--keep-stage', '--target', 'linux-x64', '--skip-client-build']), ['bun-linux-x64']);
});

test('an unknown or missing value throws with the list of valid names', () => {
  assert.throws(() => parseBinaryTargets(['--target', 'windows-x64']), (error) => {
    assert.match(error.message, /unknown --target "windows-x64"/);
    for (const name of ['linux-x64', 'darwin-x64', 'darwin-arm64', 'all', 'bun-linux-x64-musl']) {
      assert.ok(error.message.includes(name), `lists ${name}`);
    }
    return true;
  });
  assert.throws(() => parseBinaryTargets(['--target']), /--target needs a value; valid: /);
  assert.throws(() => parseBinaryTargets(['--target', '--keep-stage']), /--target needs a value/);
  assert.throws(() => parseBinaryTargets(['--target=']), /--target needs a value/);
  assert.throws(() => parseBinaryTargets(['--target', 'bun-darwin-x64-musl']), /unknown --target/);
  assert.ok(validTargetNames().includes('all'));
});

test('binaryOutfile puts each target in its own dist-bin folder', () => {
  assert.equal(binaryOutfile('bun-darwin-x64'), 'dist-bin/bun-darwin-x64/eagleeye');
  assert.equal(binaryOutfile('bun-linux-x64-musl'), 'dist-bin/bun-linux-x64-musl/eagleeye');
  assert.throws(() => binaryOutfile('../escape'), /not a Bun compile target/);
});

test('targetPlatform and hostTarget map between targets and hosts', () => {
  assert.deepEqual(targetPlatform('bun-darwin-arm64'), { os: 'darwin', arch: 'arm64' });
  assert.deepEqual(targetPlatform('bun-linux-x64-baseline'), { os: 'linux', arch: 'x64' });
  assert.equal(hostTarget('darwin', 'x64'), 'bun-darwin-x64');
  assert.equal(hostTarget('linux', 'arm64'), 'bun-linux-arm64');
  assert.equal(hostTarget('win32', 'x64'), undefined);
});

test('compileArgs is the exact bun build argument list', () => {
  assert.deepEqual(compileArgs('bun-linux-x64', { stageDistDir: 'dist-bin/.stage/dist' }), [
    'build', 'src/server/binaryEntry.mjs',
    '--compile',
    '--target=bun-linux-x64',
    '--asset=dist-bin/.stage/dist',
    '--asset=config/ca',
    '--no-compile-autoload-dotenv',
    '--no-compile-autoload-bunfig',
    '--outfile', 'dist-bin/bun-linux-x64/eagleeye',
  ]);
});

test('compileArgs refuses a staged folder not named dist', () => {
  assert.throws(() => compileArgs('bun-linux-x64', { stageDistDir: 'dist-bin/.stage/client' }), /must be named "dist"/);
  assert.throws(() => compileArgs('bun-linux-x64', {}), /stageDistDir is required/);
});
