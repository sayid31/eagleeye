// src/server/standaloneServer.test.mjs — the server plugins + static dist on a
// plain node:http host (the binary's server), end to end over real sockets.
// Runs under `node --test` and `bun test`.
//
// The process moves into a temp app root BEFORE the server is imported:
// several stores resolve `.gev-cache` from process.cwd() (some at import time),
// and nothing here may write into the repo's .gev-cache or .gev-data. The env
// is a plain object of fixture values; process.env is never written.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';

import { writeFixtureApp, freePort } from './__fixtures__/standaloneFixture.mjs';

const ORIGINAL_CWD = process.cwd();
const ROOT = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'gev-standalone-')));
process.chdir(ROOT);

const { startStandaloneServer } = await import('./standaloneServer.mjs');
const { diskAssetSource } = await import('./assetSource.mjs');

const PORT = await freePort();
const ORIGIN = `http://127.0.0.1:${PORT}`;
const ADMIN_EMAIL = 'smoke-admin@example.invalid'; // test-only
const ADMIN_PASSWORD = `test-${randomBytes(18).toString('base64url')}`; // test-only, random per run
const ENV = writeFixtureApp(ROOT, { port: PORT, adminEmail: ADMIN_EMAIL });

const PROVENANCE = Object.freeze({
  launcherAtBoot: 'binary',
  providerEnvAtBoot: Object.freeze({}),
  devFreshExternalKeysAtBoot: new Set(),
});

let app;
let flushes = 0;

before(async () => {
  app = await startStandaloneServer({
    appRoot: ROOT,
    port: PORT,
    host: '127.0.0.1',
    env: ENV,
    provenance: PROVENANCE,
    assetSource: diskAssetSource(path.join(ROOT, 'dist')),
    appVersion: '0.0.0-test',
    serverLog: { flushNow: () => { flushes += 1; } },
  });
});

after(async () => {
  await app?.close();
  process.chdir(ORIGINAL_CWD);
  fs.rmSync(ROOT, { recursive: true, force: true });
});

/** Raw request; `rawPath` is sent exactly as given (no URL normalization). */
function request(rawPath, { method = 'GET', headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port: PORT, path: rawPath, method, headers, agent: false }, (res) => {
      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks).toString() }));
      res.on('error', reject);
    });
    req.on('error', reject);
    req.end(body);
  });
}

function assertSecurityHeaders(reply, label) {
  assert.equal(reply.headers['x-frame-options'], 'DENY', label);
  assert.equal(reply.headers['content-security-policy'], "frame-ancestors 'none'", label);
  assert.equal(reply.headers['x-content-type-options'], 'nosniff', label);
}

test('the url names the bound host and port', () => {
  assert.equal(app.url, ORIGIN);
});

test('/ serves the landing page with the security headers; /login is public', async () => {
  const landing = await request('/');
  assert.equal(landing.status, 200);
  assert.match(landing.headers['content-type'], /^text\/html/);
  assert.match(landing.body, /<title>landing<\/title>/);
  assert.match(landing.body, /__GEV_CLIENT_ENV__/, 'the client env is injected');
  assertSecurityHeaders(landing, '/');
  const login = await request('/login');
  assert.equal(login.status, 200);
  assert.match(login.body, /<title>login<\/title>/);
});

test('signed out, /app and /admin redirect to the login page', async () => {
  const map = await request('/app');
  assert.equal(map.status, 302);
  assert.equal(map.headers.location, '/login?next=%2Fapp');
  const admin = await request('/admin');
  assert.equal(admin.status, 302);
  assert.match(admin.headers.location, /^\/login/);
});

test('unknown paths, dotfiles and encoded traversal answer the plain 404', async () => {
  for (const url of ['/nope', '/.env', '/%2e%2e/.env', '/dist/.env', '/assets/../.env']) {
    const reply = await request(url);
    assert.equal(reply.status, 404, url);
    assert.equal(reply.body, 'Not found', url);
    assert.ok(!reply.body.includes('test-'), `${url} leaks no fixture value`);
    assertSecurityHeaders(reply, url);
  }
});

test('hashed assets are immutable; cesium files revalidate with an ETag and 304', async () => {
  const asset = await request('/assets/app-abc123.js');
  assert.equal(asset.status, 200);
  assert.equal(asset.headers['cache-control'], 'public, max-age=31536000, immutable');
  const cesium = await request('/cesium/Cesium.js');
  assert.equal(cesium.status, 200);
  assert.equal(cesium.headers['cache-control'], 'public, max-age=3600');
  assert.match(cesium.headers.etag, /^"[0-9a-f]{32}"$/);
  const again = await request('/cesium/Cesium.js', { headers: { 'if-none-match': cesium.headers.etag } });
  assert.equal(again.status, 304);
  assert.equal(again.body, '');
});

test('/api/me answers the anonymous shape; a gated route is 401 signed out', async () => {
  const me = await request('/api/me');
  assert.equal(me.status, 200);
  const payload = JSON.parse(me.body);
  assert.equal(payload.configured, true);
  assert.equal(payload.signedIn, false);
  assert.equal(payload.user, undefined);
  const firms = await request('/api/firms/status');
  assert.equal(firms.status, 401);
});

test('a foreign Host header is refused with 403 on a loopback bind', async () => {
  const reply = await request('/login', { headers: { host: 'rebind.attacker.example' } });
  assert.equal(reply.status, 403);
  assert.ok(!reply.body.includes('attacker'), 'the refused host is not echoed');
  assertSecurityHeaders(reply, 'host 403');
  assert.equal((await request('/login', { headers: { host: `localhost:${PORT}` } })).status, 200);
});

test('sign in end to end: the bootstrap super_admin reaches /api/me and /app', async () => {
  await createSuperAdmin(ENV, ADMIN_EMAIL, ADMIN_PASSWORD);
  const signIn = await request('/api/auth/sign-in/email', {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: ORIGIN },
    body: JSON.stringify({ email: ADMIN_EMAIL, password: ADMIN_PASSWORD }),
  });
  assert.equal(signIn.status, 200, 'sign-in succeeds');
  const cookie = (signIn.headers['set-cookie'] ?? []).map((line) => line.split(';')[0]).join('; ');
  assert.ok(cookie, 'a session cookie is set');

  const me = JSON.parse((await request('/api/me', { headers: { cookie } })).body);
  assert.equal(me.signedIn, true);
  assert.equal(me.user.role, 'super_admin');
  const map = await request('/app', { headers: { cookie } });
  assert.equal(map.status, 200);
  assert.match(map.body, /<title>map<\/title>/);
  assert.match(map.body, /globalThis\.__GEV_CLIENT_ENV__=/);
});

test('close() flushes the server log, resolves, and frees the port', async () => {
  await app.close();
  assert.equal(flushes, 1);
  assert.equal(app.server.listening, false);
  const refused = await new Promise((resolve) => {
    const socket = net.connect(PORT, '127.0.0.1');
    socket.once('connect', () => { socket.destroy(); resolve(false); });
    socket.once('error', (error) => resolve(error.code === 'ECONNREFUSED'));
  });
  assert.equal(refused, true, 'nothing listens on the port any more');
  await app.close(); // idempotent
  assert.equal(flushes, 1);
});

/**
 * Create the super_admin password through the same service `bun run
 * auth:set-password` uses (`services.bootstrap`), without its Vite env loader.
 */
async function createSuperAdmin(env, email, password) {
  const { readAuthEnv } = await import('../auth/authEnv.mjs');
  const { openAuthDatabase } = await import('../auth/authDatabase.mjs');
  const { createAuthInstance } = await import('../auth/authInstance.mjs');
  const { migrateAuthDatabase } = await import('../auth/authMigrations.mjs');
  const { createAuthServices } = await import('../auth/authServices.mjs');
  const { DEFAULT_CAPABILITIES, serializeCapabilities } = await import('../auth/authCapabilities.mjs');
  const config = readAuthEnv(env, { port: PORT, rootDir: ROOT });
  assert.equal(config.ok, true, `fixture auth env is complete (missing: ${config.missing}, invalid: ${config.invalid})`);
  const { db } = await openAuthDatabase(config.databaseFile);
  try {
    const auth = createAuthInstance({ database: db, config });
    await migrateAuthDatabase(auth, db, { defaultCapabilities: serializeCapabilities(DEFAULT_CAPABILITIES) });
    const result = await createAuthServices(auth, config).bootstrap.setSuperAdminPassword(email, password);
    assert.equal(result.ok, true, `bootstrap refused: ${result.code}`);
  } finally {
    db.close();
  }
}
