// src/build/smokeChecks.test.mjs — the smoke harness's pure helpers: route
// tables, env builders, reply judge, target planning and the result table.
// Secrets here are random per run; assertions prove they never reach results.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';

import {
  ANON_CHECKS, AUTH_CHECKS, KEYLESS_CHECKS, SECURITY_HEADERS, fail, formatSmokeTable, hasFailures, judgeReply,
  pass, planTargets, securityHeaderProblems, skipped, smokeChildEnv, smokeEnvText,
} from './smokeChecks.mjs';

const okHeaders = { ...SECURITY_HEADERS, 'content-type': 'text/html; charset=utf-8' };

test('the route tables cover the briefed paths and statuses', () => {
  const byPath = (checks) => Object.fromEntries(checks.map((c) => [c.path, c.status]));
  assert.deepEqual(byPath(ANON_CHECKS), {
    '/': 200, '/login': 200, '/app': 302, '/admin': 302, '/nope': 404, '/.env': 404,
    '/%2e%2e/.env': 404, '/.gev-data/auth.db': 404, '/api/me': 200,
  });
  assert.equal(ANON_CHECKS.find((c) => c.path === '/app').location, '/login?next=%2Fapp');
  assert.deepEqual(byPath(AUTH_CHECKS), { '/api/me': 200, '/app': 200, '/dev/system': 200, '/api/admin/health': 200 });
  assert.deepEqual(byPath(KEYLESS_CHECKS), { '/api/firms/status': 200, '/api/google/3dtiles/root.json': 503, '/api/ais-live': 503 });
});

test('smokeEnvText holds the five settings and no provider key', () => {
  const secret = randomBytes(24).toString('hex'); // test-only, 48 chars
  const text = smokeEnvText({ port: 4555, host: '0.0.0.0', secret, adminEmail: 'smoke-admin@example.invalid' });
  assert.deepEqual(text.trim().split('\n').map((line) => line.split('=')[0]),
    ['BETTER_AUTH_SECRET', 'SUPER_ADMIN_EMAILS', 'BETTER_AUTH_URL', 'HOST', 'PORT']);
  assert.match(text, /^BETTER_AUTH_URL=http:\/\/127\.0\.0\.1:4555$/m);
  assert.match(text, /^HOST=0\.0\.0\.0$/m);
  assert.throws(() => smokeEnvText({ port: 1, host: 'h', secret: 'short', adminEmail: 'a@b.invalid' }), (error) => {
    assert.match(error.message, /at least 32/);
    assert.ok(!error.message.includes('short'));
    return true;
  });
});

test('smokeChildEnv keeps PATH and the temp root only', () => {
  const env = smokeChildEnv({ PATH: '/usr/bin', OPENAI_API_KEY: `test-${randomBytes(6).toString('hex')}`, HOME: '/Users/x' }, '/tmp/root');
  assert.deepEqual(env, { PATH: '/usr/bin', HOME: '/tmp/root', TMPDIR: '/tmp/root', GEV_SERVER_LOG_CONSOLE: '0' });
});

test('judgeReply passes a matching reply and names each problem otherwise', () => {
  const check = ANON_CHECKS.find((c) => c.path === '/app');
  assert.deepEqual(judgeReply(check, { status: 302, headers: { ...okHeaders, location: '/login?next=%2Fapp' }, body: '' }), []);
  const problems = judgeReply(check, { status: 200, headers: { 'x-frame-options': 'DENY', location: '/elsewhere' }, body: '' });
  assert.deepEqual(problems, [
    'missing or wrong content-security-policy', 'missing or wrong x-content-type-options',
    'status 200, expected 302', 'unexpected Location',
  ]);
  assert.deepEqual(securityHeaderProblems(okHeaders), []);
});

test('judgeReply checks type, body text and JSON fields without quoting the body', () => {
  const secretBody = `test-${randomBytes(8).toString('hex')}`;
  const check = { status: 200, type: /^application\/json/, json: { hasKey: false }, bodyIncludes: 'zzz' };
  const problems = judgeReply(check, { status: 200, headers: { ...okHeaders }, body: JSON.stringify({ hasKey: true, secretBody }) });
  assert.deepEqual(problems, ['unexpected content-type', 'body lacks zzz', 'json.hasKey is not false']);
  assert.ok(!problems.join().includes(secretBody));
  assert.deepEqual(judgeReply({ status: 200, json: { a: 1 } }, { status: 200, headers: okHeaders, body: 'not json' }), ['body is not JSON']);
});

test('planTargets runs the host target natively, linux in docker, other darwin statically', () => {
  const targets = ['bun-darwin-x64', 'bun-linux-x64', 'bun-darwin-arm64'];
  assert.deepEqual(planTargets({ platform: 'darwin', arch: 'x64', docker: true, targets }).map((p) => p.mode), ['native', 'docker', 'static']);
  assert.deepEqual(planTargets({ platform: 'darwin', arch: 'x64', docker: false, targets }).map((p) => p.mode), ['native', 'skip', 'static']);
  assert.deepEqual(planTargets({ platform: 'darwin', arch: 'arm64', docker: false, targets }).map((p) => p.mode), ['static', 'skip', 'native']);
  assert.deepEqual(planTargets({ platform: 'linux', arch: 'x64', docker: false, targets }).map((p) => p.mode), ['static', 'native', 'static']);
});

test('formatSmokeTable aligns rows, tags skips and totals them', () => {
  const rows = [pass('bun-darwin-x64', 'GET /login', '200'), fail('bun-darwin-x64', 'GET /nope', 'status 200, expected 404'),
    skipped('bun-darwin-arm64', 'run', 'cannot execute here', 'OWNER-RUN')];
  const text = formatSmokeTable(rows);
  assert.match(text, /^bun-darwin-x64 +GET \/login +PASS +200$/m);
  assert.match(text, /^bun-darwin-x64 +GET \/nope +FAIL +status 200, expected 404$/m);
  assert.match(text, /SKIPPED\[OWNER-RUN\] +cannot execute here/);
  assert.match(text, /TOTAL 1 PASS, 1 FAIL, 1 SKIPPED of 3$/);
  assert.equal(hasFailures(rows), true);
  assert.equal(hasFailures(rows.filter((row) => row.status !== 'FAIL')), false);
});
