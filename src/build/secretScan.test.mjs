// src/build/secretScan.test.mjs — which env values count as secrets, and that
// a scan reports NAMES only: no value may reach a result or an error message.
// Every value here is a fixture (test-only) or random per run.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';

import { collectSecretCandidates, isSecretName, scanBuffersForSecrets } from './secretScan.mjs';

const random = (label) => `test-${label}-${randomBytes(12).toString('hex')}`; // test-only

test('secret names: the known provider/auth keys and every *_KEY/_SECRET/_TOKEN/_PASSWORD', () => {
  for (const name of ['BETTER_AUTH_SECRET', 'OPENSKY_CLIENT_ID', 'CESIUM_ION_TOKEN', 'FIRMS_MAP_KEY', 'SOME_VENDOR_KEY',
    'X_SECRET', 'GH_TOKEN', 'SMTP_PASSWORD', 'db_password', 'GCP_CREDENTIALS']) {
    assert.equal(isSecretName(name), true, name);
  }
  for (const name of ['PATH', 'HOME', 'PORT', 'HOST', 'BETTER_AUTH_URL', 'KEYCHAIN_PATH', 'TOKENIZER']) {
    assert.equal(isSecretName(name), false, name);
  }
  assert.equal(isSecretName('SUPER_ADMIN_EMAILS', ['SUPER_ADMIN_EMAILS']), true, 'extra names count');
});

test('collectSecretCandidates keeps secret-named values and skips obvious non-secrets', () => {
  const token = random('token');
  const candidates = collectSecretCandidates([{
    CESIUM_ION_TOKEN: token,
    PATH: '/usr/bin:/bin', // not a secret name
    FEATURE_KEY: 'true', // boolean
    RETRY_TOKEN: '1234567890', // number
    ASSET_KEY: '/api/some/path', // same-origin path
    ENDPOINT_TOKEN: 'https://api.example.test/v1', // URL without credentials
    SHORT_KEY: 'abc', // below minLength
    EMPTY_SECRET: '',
    UNSET_SECRET: undefined,
  }]);
  assert.deepEqual(candidates, [{ name: 'CESIUM_ION_TOKEN', value: token }]);
});

test('a credentialed URL yields the whole URL and its password', () => {
  const password = random('pw');
  const url = `https://user:${password}@db.example.test/x`;
  const candidates = collectSecretCandidates([{ DATABASE_TOKEN: url }]);
  assert.deepEqual(candidates.map((c) => c.name), ['DATABASE_TOKEN', 'DATABASE_TOKEN']);
  assert.deepEqual(candidates.map((c) => c.value).sort(), [url, password].sort());
});

test('candidates dedupe by name + value across env objects; minLength and names options apply', () => {
  const secret = random('shared');
  const candidates = collectSecretCandidates([{ A_KEY: secret }, { A_KEY: secret, B_KEY: secret }]);
  assert.deepEqual(candidates.map((c) => c.name), ['A_KEY', 'B_KEY']);
  assert.deepEqual(collectSecretCandidates([{ X_KEY: '12345abc' }], { minLength: 9 }), []);
  assert.deepEqual(
    collectSecretCandidates([{ SUPER_ADMIN_EMAILS: 'smoke-admin@example.invalid' }], { names: ['SUPER_ADMIN_EMAILS'] }),
    [{ name: 'SUPER_ADMIN_EMAILS', value: 'smoke-admin@example.invalid' }],
  );
});

test('scanBuffersForSecrets returns matching NAMES only, sorted and unique', () => {
  const ion = random('ion');
  const openai = random('openai');
  const absent = random('absent');
  const candidates = collectSecretCandidates([{ CESIUM_ION_TOKEN: ion, OPENAI_API_KEY: openai, TOMTOM_API_KEY: absent }]);
  const buffers = [
    Buffer.from(`const a = "${openai}";`),
    new TextEncoder().encode(`x${ion}y`), // a plain Uint8Array
    Buffer.from(`again ${openai}`),
  ];
  const names = scanBuffersForSecrets(buffers, candidates);
  assert.deepEqual(names, ['CESIUM_ION_TOKEN', 'OPENAI_API_KEY']);
  const serialized = JSON.stringify(names);
  for (const value of [ion, openai, absent]) assert.ok(!serialized.includes(value), 'no value in the result');
  assert.deepEqual(scanBuffersForSecrets([Buffer.from('clean bundle')], candidates), []);
});

test('a bad buffer fails without echoing any value it was given', () => {
  const secret = random('leak');
  const candidates = [{ name: 'X_SECRET', value: secret }];
  assert.throws(() => scanBuffersForSecrets([Buffer.from('ok'), secret], candidates), (error) => {
    assert.match(error.message, /input #1 is not a Buffer/);
    assert.ok(!error.message.includes(secret), 'no value in the error');
    assert.ok(!String(error.stack).includes(secret), 'no value in the stack');
    return true;
  });
});
