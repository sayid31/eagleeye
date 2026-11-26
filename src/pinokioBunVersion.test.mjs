import assert from 'node:assert/strict';
import test from 'node:test';
import { MIN_BUN_VERSION, checkBunVersion, isBunVersionAtLeast, parseBunVersion } from '../scripts/bun-version.mjs';
import { assertUsableBun } from '../scripts/pinokio-install.mjs';

test('the Pinokio Bun floor is 1.4.0, the first Bun that reads bun.lock v2', () => {
  assert.equal(MIN_BUN_VERSION, '1.4.0');
});

test('Bun versions parse with or without a v prefix or prerelease tag', () => {
  assert.deepEqual(parseBunVersion('1.4.4'), [1, 4, 4]);
  assert.deepEqual(parseBunVersion('v1.4.0\n'), [1, 4, 0]);
  assert.deepEqual(parseBunVersion('1.5.0-canary.12'), [1, 5, 0]);
  assert.equal(parseBunVersion('bun'), null);
  assert.equal(parseBunVersion(''), null);
});

test('the version guard rejects 1.3.11 and accepts 1.4.0, 1.4.4 and newer majors', () => {
  assert.equal(isBunVersionAtLeast('1.3.11'), false);
  assert.equal(isBunVersionAtLeast('1.4.0'), true);
  assert.equal(isBunVersionAtLeast('1.4.4'), true);
  assert.equal(isBunVersionAtLeast('2.0.0'), true);
  assert.equal(isBunVersionAtLeast('0.9.99'), false);

  const old = checkBunVersion('1.3.11');
  assert.equal(old.ok, false);
  assert.equal(old.message, 'Bun 1.3.11 is too old; this project needs Bun 1.4.0 or newer — update Pinokio');
  assert.deepEqual(checkBunVersion('1.4.0'), { ok: true, message: 'Bun 1.4.0 (needs 1.4.0 or newer)' });
  assert.equal(checkBunVersion('1.4.4').ok, true);
});

test('the version guard rejects a missing or unreadable bun with the minimum named', () => {
  for (const missing of [null, undefined, '', '   ']) {
    const verdict = checkBunVersion(missing);
    assert.equal(verdict.ok, false);
    assert.match(verdict.message, /^Bun was not found; this project needs Bun 1\.4\.0 or newer/);
    assert.match(verdict.message, /update Pinokio/);
  }
  const garbled = checkBunVersion('not-a-version');
  assert.equal(garbled.ok, false);
  assert.match(garbled.message, /unreadable version \(not-a-version\).*Bun 1\.4\.0 or newer/);
});

test('the Pinokio install stops before installing when bun is missing or too old', (t) => {
  const errors = [];
  t.mock.method(console, 'error', (line) => errors.push(line));
  t.mock.method(console, 'log', () => {});
  t.mock.method(process, 'exit', (code) => { throw new Error(`exit ${code}`); });

  assert.throws(() => assertUsableBun(() => ({ name: 'bun', available: true, version: '1.3.11' })), /exit 1/);
  assert.throws(() => assertUsableBun(() => ({ name: 'bun', available: false, version: null })), /exit 1/);
  assert.deepEqual(errors, [
    '[Pinokio] Bun 1.3.11 is too old; this project needs Bun 1.4.0 or newer — update Pinokio',
    '[Pinokio] Bun was not found; this project needs Bun 1.4.0 or newer to install its dependencies — update Pinokio, or install Bun from https://bun.sh',
  ]);

  assert.doesNotThrow(() => assertUsableBun(() => ({ name: 'bun', available: true, version: '1.4.4' })));
  assert.equal(process.exit.mock.callCount(), 2);
});
