// src/build/smokeSeed.test.mjs — the smoke harness seeds the super admin into
// a temp root's auth.db (random secret and password per run, never the repo's).
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { seedSuperAdmin } from './smokeSeed.mjs';

const ROOT = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'gev-smoke-seed-')));
after(() => fs.rmSync(ROOT, { recursive: true, force: true }));

const EMAIL = 'smoke-admin@example.invalid'; // test-only
const env = () => ({
  BETTER_AUTH_SECRET: randomBytes(24).toString('hex'), // random per run
  SUPER_ADMIN_EMAILS: EMAIL,
  BETTER_AUTH_URL: 'http://127.0.0.1:4999',
});

test('seeds the super admin into <root>/.gev-data/auth.db', async () => {
  await seedSuperAdmin({ root: ROOT, env: env(), port: 4999, email: EMAIL, password: `test-${randomBytes(12).toString('base64url')}` });
  assert.ok(fs.statSync(path.join(ROOT, '.gev-data', 'auth.db')).size > 0);
});

test('a refused seed fails with the code, not the password', async () => {
  const password = `test-${randomBytes(12).toString('base64url')}`;
  await assert.rejects(
    seedSuperAdmin({ root: ROOT, env: env(), port: 4999, email: 'someone@example.invalid', password }),
    (error) => {
      assert.match(error.message, /seeding the super admin was refused: NOT_A_SUPER_ADMIN_EMAIL/);
      assert.ok(!error.message.includes(password));
      return true;
    },
  );
});

test('an incomplete auth env fails naming what is missing', async () => {
  await assert.rejects(seedSuperAdmin({ root: ROOT, env: {}, port: 4999, email: EMAIL, password: 'unused-test-pw' }), /smoke auth env is incomplete \(missing: /);
});
