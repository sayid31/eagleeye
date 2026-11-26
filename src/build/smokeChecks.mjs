// src/build/smokeChecks.mjs
/**
 * Pure parts of the binary smoke harness (`scripts/smoke-binary.mjs`): the
 * expected-route tables, the test `.env` and child-env builders, the reply
 * judge, which targets can run where, and the PASS/FAIL table. No I/O.
 *
 * Nothing here prints or returns a secret from a result: callers pass values
 * in, and results/formatting carry check ids and plain-language details only.
 *
 * @module build/smokeChecks
 */

/** Headers every response must carry (plan fact 9). */
export const SECURITY_HEADERS = Object.freeze({
  'x-frame-options': 'DENY',
  'content-security-policy': "frame-ancestors 'none'",
  'x-content-type-options': 'nosniff',
});

/** Signed-out checks. `status` is exact; `location`, `type`, `bodyIncludes`, `json` are optional. */
export const ANON_CHECKS = Object.freeze([
  { id: 'GET / (landing)', path: '/', status: 200, type: /^text\/html/ },
  { id: 'GET /login', path: '/login', status: 200, type: /^text\/html/ },
  { id: 'GET /app signed out', path: '/app', status: 302, location: '/login?next=%2Fapp' },
  { id: 'GET /admin signed out', path: '/admin', status: 302, location: /^\/login/ },
  { id: 'GET /nope', path: '/nope', status: 404 },
  { id: 'GET /.env', path: '/.env', status: 404 },
  { id: 'GET /%2e%2e/.env', path: '/%2e%2e/.env', status: 404 },
  { id: 'GET /.gev-data/auth.db', path: '/.gev-data/auth.db', status: 404 },
  { id: 'GET /api/me signed out', path: '/api/me', status: 200, json: { configured: true, signedIn: false } },
]);

/** Checks made with the super_admin session cookie. */
export const AUTH_CHECKS = Object.freeze([
  { id: 'GET /api/me super_admin', path: '/api/me', status: 200, json: { signedIn: true } },
  { id: 'GET /app signed in', path: '/app', status: 200, type: /^text\/html/, bodyIncludes: '__GEV_CLIENT_ENV__' },
  { id: 'GET /dev/system', path: '/dev/system', status: 200, type: /^text\/html/ },
  { id: 'GET /api/admin/health', path: '/api/admin/health', status: 200, type: /^application\/json/ },
]);

/** Keyless routes that need no network (the server was started without provider keys). */
export const KEYLESS_CHECKS = Object.freeze([
  { id: 'GET /api/firms/status keyless', path: '/api/firms/status', status: 200, json: { hasKey: false } },
  { id: 'GET /api/google/3dtiles/root.json keyless', path: '/api/google/3dtiles/root.json', status: 503, json: { error: 'google_maps_key_not_configured' } },
  { id: 'GET /api/ais-live keyless', path: '/api/ais-live', status: 503, type: /^application\/json/ },
]);

/** Network routes, only with `--online`. */
export const ONLINE_CHECKS = Object.freeze([
  { id: 'GET /api/celestrak (online)', path: '/api/celestrak?group=stations', status: 200 },
  { id: 'GET /api/nominatim/search (online)', path: '/api/nominatim/search?q=Paris', status: 200 },
]);

/**
 * The test `.env` text for one run. `secret` and `adminEmail` come from the caller.
 * @param {{ port: number, host: string, secret: string, adminEmail: string }} options
 * @returns {string} `.env` file text (contains the secret: never print it).
 */
export function smokeEnvText({ port, host, secret, adminEmail }) {
  if (String(secret).length < 32) throw new Error('smokeEnvText: the auth secret must be at least 32 characters');
  return [
    `BETTER_AUTH_SECRET=${secret}`,
    `SUPER_ADMIN_EMAILS=${adminEmail}`,
    `BETTER_AUTH_URL=http://127.0.0.1:${port}`,
    `HOST=${host}`,
    `PORT=${port}`,
    '',
  ].join('\n');
}

/**
 * The only environment a native binary gets: PATH, HOME and TMPDIR (both the
 * temp root) and the console-log switch. No provider key and nothing from the
 * parent's `.env`-derived values can reach it.
 * @param {{ PATH?: string }} parentEnv Only `PATH` is read.
 * @param {string} tmpRoot
 * @returns {Record<string, string>}
 */
export function smokeChildEnv(parentEnv, tmpRoot) {
  return { PATH: parentEnv.PATH ?? '', HOME: tmpRoot, TMPDIR: tmpRoot, GEV_SERVER_LOG_CONSOLE: '0' };
}

/** Problems with the security headers of one reply (header names only). */
export function securityHeaderProblems(headers) {
  return Object.entries(SECURITY_HEADERS)
    .filter(([name, want]) => headers[name] !== want)
    .map(([name]) => `missing or wrong ${name}`);
}

const matches = (expected, actual) => (expected instanceof RegExp ? expected.test(String(actual)) : expected === actual);

/**
 * Judge a reply against a check.
 * @param {object} check One entry of the check tables.
 * @param {{ status: number, headers: Record<string, string|undefined>, body: Buffer|string }} reply
 * @returns {string[]} Problems; empty means the check passed. Bodies are never quoted.
 */
export function judgeReply(check, reply) {
  const problems = securityHeaderProblems(reply.headers);
  if (reply.status !== check.status) problems.push(`status ${reply.status}, expected ${check.status}`);
  if (check.location !== undefined && !matches(check.location, reply.headers.location)) problems.push('unexpected Location');
  if (check.type && !check.type.test(String(reply.headers['content-type'] ?? ''))) problems.push('unexpected content-type');
  const text = Buffer.isBuffer(reply.body) ? reply.body.toString('utf8') : String(reply.body);
  if (check.bodyIncludes && !text.includes(check.bodyIncludes)) problems.push(`body lacks ${check.bodyIncludes}`);
  if (check.json) {
    let parsed;
    try { parsed = JSON.parse(text); } catch { problems.push('body is not JSON'); }
    if (parsed) {
      for (const [key, want] of Object.entries(check.json)) {
        if (parsed[key] !== want) problems.push(`json.${key} is not ${JSON.stringify(want)}`);
      }
    }
  }
  return problems;
}

/**
 * How each built target is smoked on this host.
 * @param {{ platform: string, arch: string, docker: boolean, targets: string[] }} options
 * @returns {Array<{ target: string, mode: 'native'|'docker'|'static'|'skip', reason?: string }>}
 */
export function planTargets({ platform, arch, docker, targets }) {
  return targets.map((target) => {
    const [, os, cpu] = /^bun-(\w+)-(\w+)/.exec(target) ?? [];
    if (os === platform && cpu === arch) return { target, mode: 'native' };
    if (os === 'linux' && cpu === 'x64' && docker) return { target, mode: 'docker' };
    if (os === 'darwin') return { target, mode: 'static', reason: `${cpu} binary on a ${arch} host: header, signature and size only` };
    return { target, mode: 'skip', reason: 'needs --docker (linux-x64) or a matching host' };
  });
}

/** Row factory: status PASS | FAIL | SKIPPED (SKIPPED carries a tag such as OWNER-RUN or ENV). */
export const pass = (target, id, detail = '') => ({ target, id, status: 'PASS', detail });
export const fail = (target, id, detail) => ({ target, id, status: 'FAIL', detail });
export const skipped = (target, id, detail, tag = 'OWNER-RUN') => ({ target, id, status: 'SKIPPED', tag, detail });

/**
 * Table text plus a totals line.
 * @param {Array<{ target: string, id: string, status: string, tag?: string, detail?: string }>} rows
 * @returns {string}
 */
export function formatSmokeTable(rows) {
  const label = (row) => (row.status === 'SKIPPED' ? `SKIPPED[${row.tag}]` : row.status);
  const width = (pick) => Math.max(...rows.map((row) => pick(row).length), 1);
  const wTarget = width((row) => row.target);
  const wId = width((row) => row.id);
  const wLabel = width(label);
  const lines = rows.map((row) => `${row.target.padEnd(wTarget)}  ${row.id.padEnd(wId)}  ${label(row).padEnd(wLabel)}  ${row.detail ?? ''}`.trimEnd());
  const count = (status) => rows.filter((row) => row.status === status).length;
  return `${lines.join('\n')}\nTOTAL ${count('PASS')} PASS, ${count('FAIL')} FAIL, ${count('SKIPPED')} SKIPPED of ${rows.length}`;
}

/** Whether any row failed. */
export const hasFailures = (rows) => rows.some((row) => row.status === 'FAIL');
