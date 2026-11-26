#!/usr/bin/env node
// scripts/smoke-binary.mjs — `bun run smoke:binary [--docker] [--online] [--target <name>]`
/**
 * Smoke-tests the built binaries (plan/bun-binary-design.md, W10): the one
 * matching this host natively, linux-x64 in debian:bookworm-slim with
 * `--docker`, and for darwin binaries of another CPU only `file`, `codesign -v`
 * and size (SKIPPED[OWNER-RUN] for the run itself). Each run uses a throwaway
 * root, a cleared environment and a random auth secret; the repo's .gev-data
 * and .gev-cache are never touched. Secret values are never printed.
 */
import { spawn, spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import zlib from 'node:zlib';

import { binaryOutfile, parseBinaryTargets } from '../src/build/binaryTargets.mjs';
import { scanBuffersForSecrets } from '../src/build/secretScan.mjs';
import {
  ANON_CHECKS, AUTH_CHECKS, KEYLESS_CHECKS, ONLINE_CHECKS, fail, formatSmokeTable, hasFailures, judgeReply,
  pass, planTargets, skipped, smokeChildEnv, smokeEnvText,
} from '../src/build/smokeChecks.mjs';
import { seedSuperAdmin } from '../src/build/smokeSeed.mjs';
import { formatBytes } from '../src/build/stageTree.mjs';
import packageJson from '../package.json' with { type: 'json' };

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const STAGE_DIST = path.join(ROOT, 'dist-bin', '.stage', 'dist');
const ADMIN_EMAIL = 'smoke-admin@example.invalid'; // test-only
const IMAGE = 'debian:bookworm-slim';
const READY_MS = 30000;
const EXIT_MS = 5000;
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
const sh = (cmd, args, opts = {}) => spawnSync(cmd, args, { encoding: 'utf8', ...opts });

/** One request; the path is sent exactly as given and the body is not decoded. */
function request(port, rawPath, { method = 'GET', headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, path: rawPath, method, headers, agent: false }, (res) => {
      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
      res.on('error', reject);
    });
    req.setTimeout(15000, () => req.destroy(new Error(`timeout on ${method} ${rawPath}`)));
    req.on('error', reject);
    req.end(body);
  });
}

function freePort() {
  return new Promise((resolve, reject) => {
    const probe = net.createServer().once('error', reject);
    probe.listen(0, '127.0.0.1', () => { const { port } = probe.address(); probe.close(() => resolve(port)); });
  });
}

/** Run each table entry; rows carry ids and problem texts only. */
async function runChecks(target, port, checks, headers = {}) {
  const rows = [];
  for (const check of checks) {
    try {
      const problems = judgeReply(check, await request(port, check.path, { headers }));
      rows.push(problems.length ? fail(target, check.id, problems.join('; ')) : pass(target, check.id, String(check.status)));
    } catch (error) {
      rows.push(fail(target, check.id, `request failed: ${error.message}`));
    }
  }
  return rows;
}

/** /cesium, /assets: byte-identity with the staged dist, br, ETag/304, immutable, headers. */
async function staticChecks(target, port) {
  const rows = [];
  const asset = fs.existsSync(path.join(STAGE_DIST, 'cesium', 'Cesium.js')) ? path.join(STAGE_DIST, 'cesium', 'Cesium.js') : null;
  if (!asset) return [skipped(target, 'static assets vs stage', 'no dist-bin/.stage/dist; build with --keep-stage', 'ENV')];
  const want = sha256(fs.readFileSync(asset));
  const plain = await request(port, '/cesium/Cesium.js');
  const typeOk = /javascript/.test(String(plain.headers['content-type']));
  rows.push(plain.status === 200 && typeOk && sha256(plain.body) === want
    ? pass(target, 'cesium/Cesium.js bytes', 'sha256 equals the staged file')
    : fail(target, 'cesium/Cesium.js bytes', `status ${plain.status}, js type ${typeOk}, sha match ${sha256(plain.body) === want}`));
  const br = await request(port, '/cesium/Cesium.js', { headers: { 'accept-encoding': 'br' } });
  const brSha = br.headers['content-encoding'] === 'br' ? sha256(zlib.brotliDecompressSync(br.body)) : null;
  rows.push(brSha === want ? pass(target, 'cesium br', `${formatBytes(br.body.length)} on the wire`) : fail(target, 'cesium br', `content-encoding ${br.headers['content-encoding']}`));
  const etag = plain.headers.etag;
  const again = etag ? await request(port, '/cesium/Cesium.js', { headers: { 'if-none-match': etag } }) : null;
  rows.push(again?.status === 304 ? pass(target, 'cesium ETag then 304') : fail(target, 'cesium ETag then 304', `etag ${Boolean(etag)}, second status ${again?.status}`));
  const jsAsset = fs.readdirSync(path.join(STAGE_DIST, 'assets')).find((name) => name.endsWith('.js'));
  const hashed = await request(port, `/assets/${jsAsset}`);
  rows.push(hashed.status === 200 && /immutable/.test(String(hashed.headers['cache-control']))
    ? pass(target, 'assets/*.js immutable', hashed.headers['cache-control'])
    : fail(target, 'assets/*.js immutable', `status ${hashed.status}, cache-control ${hashed.headers['cache-control']}`));
  return rows;
}

/** Sign in as the seeded super admin; returns the cookie header value. */
async function signIn(port, password) {
  const reply = await request(port, '/api/auth/sign-in/email', {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: `http://127.0.0.1:${port}` },
    body: JSON.stringify({ email: ADMIN_EMAIL, password }),
  });
  const cookie = [reply.headers['set-cookie'] ?? []].flat().map((line) => line.split(';')[0]).join('; ');
  if (reply.status !== 200 || !cookie) throw new Error(`sign-in answered ${reply.status}, cookie ${Boolean(cookie)}`);
  return cookie;
}

async function waitForMe(port, alive) {
  const deadline = Date.now() + READY_MS;
  while (Date.now() < deadline) {
    if (!alive()) throw new Error('the binary exited before it answered /api/me');
    try { if ((await request(port, '/api/me')).status === 200) return; } catch { /* not listening yet: retry until the deadline */ }
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  throw new Error(`no /api/me answer within ${READY_MS} ms`);
}

/** Start the binary natively or in docker; returns `{ alive, term }` where term() → { code, ms }. */
function launch(mode, binary, tmp, port) {
  if (mode === 'native') {
    const child = spawn(binary, [], { cwd: tmp, env: smokeChildEnv(process.env, tmp), stdio: 'ignore' });
    const exited = new Promise((resolve) => child.once('exit', (code, signal) => resolve(code ?? signal)));
    let done = false;
    exited.then(() => { done = true; });
    return { alive: () => !done, term: async () => {
      const t0 = Date.now();
      child.kill('SIGTERM');
      const code = await Promise.race([exited, new Promise((r) => setTimeout(() => r('timeout'), EXIT_MS))]);
      if (code === 'timeout') child.kill('SIGKILL');
      return { code, ms: Date.now() - t0 };
    } };
  }
  const name = `eagleeye-smoke-${randomBytes(4).toString('hex')}`;
  const uid = `${process.getuid()}:${process.getgid()}`;
  const started = sh('docker', ['run', '-d', '--name', name, '--user', uid, '-p', `127.0.0.1:${port}:${port}`,
    '-v', `${binary}:/usr/local/bin/eagleeye:ro`, '-v', `${tmp}:/data`, '-w', '/data', '-e', 'HOME=/data', '-e', 'GEV_SERVER_LOG_CONSOLE=0', IMAGE, 'eagleeye']);
  if (started.status !== 0) throw new Error(`docker run failed: ${String(started.stderr).trim().split('\n').pop()}`);
  const running = () => sh('docker', ['inspect', '-f', '{{.State.Running}}', name]).stdout.trim() === 'true';
  return { alive: running, term: async () => {
    const t0 = Date.now();
    sh('docker', ['kill', '--signal=SIGTERM', name]);
    const waited = sh('docker', ['wait', name], { timeout: EXIT_MS });
    const code = waited.status === 0 ? Number(waited.stdout.trim()) : 'timeout';
    sh('docker', ['rm', '-f', name]);
    return { code, ms: Date.now() - t0 };
  } };
}

/** Run one binary end to end; returns result rows. */
async function smokeRun(target, mode, binary, { online }) {
  const rows = [];
  // Docker (colima) only mounts $HOME into its VM, not macOS's /var/folders temp dir.
  const parent = mode === 'docker' ? path.join(os.homedir(), '.gev-smoke') : os.tmpdir();
  fs.mkdirSync(parent, { recursive: true });
  const tmp = fs.realpathSync(fs.mkdtempSync(path.join(parent, 'gev-smoke-')));
  const secret = randomBytes(24).toString('hex'); // 48 chars, random per run
  const password = `test-${randomBytes(18).toString('base64url')}`; // test-only
  const port = await freePort();
  const repoCacheBefore = fs.statSync(path.join(ROOT, '.gev-cache'), { throwIfNoEntry: false })?.mtimeMs ?? null;
  const env = { BETTER_AUTH_SECRET: secret, SUPER_ADMIN_EMAILS: ADMIN_EMAIL, BETTER_AUTH_URL: `http://127.0.0.1:${port}` };
  fs.writeFileSync(path.join(tmp, '.env'), smokeEnvText({ port, host: mode === 'docker' ? '0.0.0.0' : '127.0.0.1', secret, adminEmail: ADMIN_EMAIL }));
  let proc;
  try {
    const version = sh(binary, ['--version'], { cwd: tmp, env: smokeChildEnv(process.env, tmp) });
    rows.push(mode === 'native' ? (version.stdout.trim() === packageJson.version ? pass(target, '--version', packageJson.version) : fail(target, '--version', 'differs from the bundled package.json version')) : skipped(target, '--version', 'runs natively only', 'N/A'));
    await seedSuperAdmin({ root: tmp, env, port, email: ADMIN_EMAIL, password });
    rows.push(pass(target, 'seed auth.db (node:sqlite)', 'closed before launch'));
    proc = launch(mode, binary, tmp, port);
    await waitForMe(port, proc.alive);
    rows.push(pass(target, 'boot + /api/me', mode));
    rows.push(...await runChecks(target, port, ANON_CHECKS), ...await staticChecks(target, port));
    const cookie = await signIn(port, password);
    rows.push(pass(target, 'sign-in (super_admin)', 'session cookie set'));
    const authed = [...AUTH_CHECKS, ...KEYLESS_CHECKS, ...(online ? ONLINE_CHECKS : [])];
    rows.push(...await runChecks(target, port, authed, { cookie }));
    const { code, ms } = await proc.term();
    proc = undefined;
    rows.push(code === 0 && ms < EXIT_MS ? pass(target, 'SIGTERM exit 0', `${ms} ms`) : fail(target, 'SIGTERM exit 0', `exit ${code} after ${ms} ms`));
    rows.push(fs.existsSync(path.join(tmp, '.gev-cache', 'server-log.json')) ? pass(target, 'server-log.json flushed in root') : fail(target, 'server-log.json flushed in root', 'missing'));
    const repoCacheAfter = fs.statSync(path.join(ROOT, '.gev-cache'), { throwIfNoEntry: false })?.mtimeMs ?? null;
    rows.push(repoCacheBefore === repoCacheAfter ? pass(target, 'nothing written outside root', 'repo .gev-cache unchanged') : fail(target, 'nothing written outside root', 'repo .gev-cache mtime changed'));
    const leaked = scanBuffersForSecrets([fs.readFileSync(binary)], [{ name: 'BETTER_AUTH_SECRET', value: secret }, { name: 'SMOKE_ADMIN_PASSWORD', value: password }]);
    rows.push(leaked.length ? fail(target, 'binary holds no test values', `found: ${leaked.join(', ')}`) : pass(target, 'binary holds no test values', 'names checked: BETTER_AUTH_SECRET, SMOKE_ADMIN_PASSWORD'));
  } catch (error) {
    rows.push(fail(target, 'smoke run aborted', String(error.message).replaceAll(secret, '***').replaceAll(password, '***')));
  } finally {
    await proc?.term();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  return rows;
}

/** `file`, `codesign -v` and size, for a binary this host cannot run. */
function staticRows(target, binary, reason) {
  const size = formatBytes(fs.statSync(binary).size);
  const kind = sh('file', ['-b', binary]);
  const arch = target.endsWith('arm64') ? 'arm64' : 'x86_64';
  const rows = [/Mach-O/.test(kind.stdout) && kind.stdout.includes(arch) ? pass(target, 'file: Mach-O', `${arch}, ${size}`) : fail(target, 'file: Mach-O', `unexpected file type (${size})`)];
  const sign = sh('codesign', ['-v', binary]);
  rows.push(sign.error ? skipped(target, 'codesign -v', 'no codesign on this host', 'OWNER-RUN') : sign.status === 0 ? pass(target, 'codesign -v', 'valid') : fail(target, 'codesign -v', 'signature invalid; re-sign on a Mac'));
  rows.push(skipped(target, 'run the binary', reason, 'OWNER-RUN'));
  return rows;
}

async function main() {
  const { values } = parseArgs({ args: process.argv.slice(2).filter((a) => a !== '--'), strict: true, options: {
    docker: { type: 'boolean' }, online: { type: 'boolean' }, target: { type: 'string', multiple: true },
  } });
  const docker = Boolean(values.docker);
  if (docker && sh('docker', ['info', '--format', '{{.ServerVersion}}']).status !== 0) {
    throw new Error('docker is not reachable (`docker info` failed); start it yourself (e.g. `colima start`), this harness does not start VMs');
  }
  const plan = planTargets({ platform: process.platform, arch: process.arch, docker, targets: parseBinaryTargets(process.argv.slice(2).filter((a) => a !== '--')) });
  const rows = [];
  for (const { target, mode, reason } of plan) {
    const binary = path.join(ROOT, binaryOutfile(target));
    if (!fs.existsSync(binary)) { rows.push(skipped(target, 'binary present', `${binaryOutfile(target)} not built (bun run build:binary)`, 'ENV')); continue; }
    console.log(`[smoke:binary] ${target}: ${mode} (${formatBytes(fs.statSync(binary).size)})`);
    if (mode === 'skip') rows.push(skipped(target, 'run the binary', reason, 'ENV'));
    else if (mode === 'static') rows.push(...staticRows(target, binary, reason));
    else rows.push(...await smokeRun(target, mode, binary, { online: Boolean(values.online) }));
  }
  console.log(`\n${formatSmokeTable(rows)}`);
  process.exit(hasFailures(rows) ? 1 : 0);
}

main().catch((error) => {
  console.error(`[smoke:binary] FAILED: ${error?.message ?? error}`);
  process.exit(1);
});
