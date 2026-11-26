// src/server/binaryEntry.test.mjs — the binary bootstrap, run unbundled as a
// subprocess (`bun src/server/binaryEntry.mjs --root <tmp>`), the way the
// compiled binary starts. Runs under `node --test` and `bun test`; skipped
// when `bun` is not on PATH.
//
// The child gets a minimal env (PATH, HOME) so no shell key reaches it; its
// auth config comes from the fixture `.env` in the temp root. Child output is
// never echoed whole (it is ours, but the rule is: never print env values).
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import packageJson from '../../package.json' with { type: 'json' };
import { writeFixtureApp, freePort } from './__fixtures__/standaloneFixture.mjs';

const ENTRY = fileURLToPath(new URL('./binaryEntry.mjs', import.meta.url));
const BUN = process.versions.bun ? process.execPath : 'bun';
const HAS_BUN = !spawnSync(BUN, ['--version'], { stdio: 'ignore' }).error;
const SKIP = HAS_BUN ? false : 'bun is not on PATH';
const EXIT_DEADLINE_MS = 6000;

const ROOT = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'gev-binary-entry-')));
after(() => fs.rmSync(ROOT, { recursive: true, force: true }));

/** PATH and HOME only: nothing from the developer's shell (keys, HOST, PORT, GEV_HOME). */
const CHILD_ENV = { PATH: process.env.PATH ?? '', HOME: ROOT };

function getStatus(port, rawPath) {
  return new Promise((resolve, reject) => {
    http.get({ host: '127.0.0.1', port, path: rawPath, agent: false }, (res) => {
      res.resume();
      res.on('end', () => resolve(res.statusCode));
    }).on('error', reject);
  });
}

/** Resolve with the first stdout line matching `pattern`; reject on exit or after `ms`. */
function waitForLine(child, pattern, ms) {
  return new Promise((resolve, reject) => {
    let buffered = '';
    const timer = setTimeout(() => reject(new Error(`no line matching ${pattern} within ${ms} ms`)), ms);
    child.stdout.on('data', (chunk) => {
      buffered += chunk;
      const line = buffered.split('\n').find((candidate) => pattern.test(candidate));
      if (line) { clearTimeout(timer); resolve(line); }
    });
    child.once('exit', (code) => { clearTimeout(timer); reject(new Error(`entry exited early with code ${code}`)); });
  });
}

test('--version prints the package version and exits 0', { skip: SKIP }, () => {
  const result = spawnSync(BUN, [ENTRY, '--root', ROOT, '--version'], { env: CHILD_ENV, encoding: 'utf8' });
  assert.equal(result.status, 0);
  assert.equal(result.stdout.trim(), packageJson.version);
});

test('unbundled (no embedded dist/), --version reads the root package.json', { skip: SKIP }, () => {
  // A compiled binary reports its bundled version instead (binaryEmbedded.test.mjs, smoke:binary).
  const root = fs.mkdtempSync(path.join(ROOT, 'versioned-'));
  fs.writeFileSync(path.join(root, 'package.json'), JSON.stringify({ version: '0.0.0-root-checkout' }));
  const result = spawnSync(BUN, [ENTRY, '--root', root, '--version'], { env: CHILD_ENV, encoding: 'utf8' });
  assert.equal(result.status, 0);
  assert.equal(result.stdout.trim(), '0.0.0-root-checkout');
});

test('an unknown flag fails with exit 1 and a usage hint', { skip: SKIP }, () => {
  const result = spawnSync(BUN, [ENTRY, '--root', ROOT, '--no-such-flag'], { env: CHILD_ENV, encoding: 'utf8' });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /\[eagleeye\] failed to start: .*no-such-flag/);
  assert.match(result.stderr, /--help/);
});

test('boots from --root, serves /login, and exits 0 on SIGTERM', { skip: SKIP, timeout: 30000 }, async () => {
  const port = await freePort();
  const env = writeFixtureApp(ROOT, { port });
  const secrets = [env.BETTER_AUTH_SECRET, env.CESIUM_ION_TOKEN];
  const child = spawn(BUN, [ENTRY, '--root', ROOT, '--port', String(port)], {
    cwd: os.tmpdir(), env: CHILD_ENV, stdio: ['ignore', 'pipe', 'pipe'],
  });
  let stderr = '';
  child.stderr.on('data', (chunk) => { stderr += chunk; });
  const exited = new Promise((resolve) => child.once('exit', (code, signal) => resolve({ code, signal })));
  try {
    const line = await waitForLine(child, /EagleEye listening on /, 20000);
    assert.equal(line, `EagleEye listening on http://127.0.0.1:${port} (root ${ROOT})`);
    for (const value of secrets) assert.ok(!line.includes(value), 'the listening line carries no secret');
    assert.equal(await getStatus(port, '/login'), 200);
    assert.equal(await getStatus(port, '/app'), 302);
  } catch (error) {
    child.kill('SIGKILL');
    throw error;
  }

  const sentAt = Date.now();
  child.kill('SIGTERM');
  const timeout = new Promise((resolve) => setTimeout(() => resolve('timeout'), EXIT_DEADLINE_MS).unref());
  const outcome = await Promise.race([exited, timeout]);
  if (outcome === 'timeout') child.kill('SIGKILL');
  assert.deepEqual(outcome, { code: 0, signal: null }, `clean exit within ${EXIT_DEADLINE_MS} ms`);
  assert.ok(Date.now() - sentAt < EXIT_DEADLINE_MS);
  assert.ok(!secrets.some((value) => stderr.includes(value)), 'stderr carries no secret');
  assert.ok(fs.existsSync(path.join(ROOT, '.gev-data', 'auth.db')), 'the auth database lives in the root');
});
