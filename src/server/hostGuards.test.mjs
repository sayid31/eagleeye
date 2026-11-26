import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';

import { SECURITY_HEADERS, hostAllowlist, isAllowedHost, securityHeaders } from './hostGuards.mjs';
import { createMiddlewareHost } from './middlewareHost.mjs';

/** Serve `host` on an ephemeral port; returns `{ port, url, close }`. */
async function serve(host) {
  const server = http.createServer((req, res) => host.handle(req, res));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  return {
    port,
    url: `http://127.0.0.1:${port}`,
    close: () => new Promise((resolve) => { server.closeAllConnections?.(); server.close(resolve); }),
  };
}

/** GET with an explicit Host header (fetch forbids overriding Host, so use node:http). */
function getWithHost(port, hostHeader, path = '/') {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, path, headers: { host: hostHeader } }, (res) => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (chunk) => { body += chunk; });
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body }));
    });
    req.on('error', reject);
    req.end();
  });
}

function assertSecurityHeaders(reply, label) {
  assert.equal(reply.headers.get('x-frame-options'), 'DENY', `${label}: X-Frame-Options`);
  assert.equal(reply.headers.get('content-security-policy'), "frame-ancestors 'none'", `${label}: CSP`);
  assert.equal(reply.headers.get('x-content-type-options'), 'nosniff', `${label}: nosniff`);
}

test('securityHeaders puts the framing baseline on 200, 404 and 500 responses', async (t) => {
  const host = createMiddlewareHost();
  host.use(securityHeaders());
  host.use('/ok', (_req, res) => res.end('ok'));
  host.use('/boom', () => { throw new Error('boom'); });
  const app = await serve(host);
  t.after(app.close);

  const original = console.error;
  console.error = () => {};
  try {
    const ok = await fetch(`${app.url}/ok`);
    const missing = await fetch(`${app.url}/missing`);
    const failed = await fetch(`${app.url}/boom`);
    assert.deepEqual([ok.status, missing.status, failed.status], [200, 404, 500]);
    assertSecurityHeaders(ok, '200');
    assertSecurityHeaders(missing, '404');
    assertSecurityHeaders(failed, '500');
  } finally {
    console.error = original;
  }
});

test('securityHeaders is a baseline: a later handler\'s own CSP wins, by setHeader or writeHead', async (t) => {
  const host = createMiddlewareHost();
  host.use(securityHeaders());
  host.use('/set', (_req, res) => { res.setHeader('Content-Security-Policy', "default-src 'self'; frame-ancestors 'none'"); res.end(); });
  host.use('/head', (_req, res) => { res.writeHead(200, { 'Content-Security-Policy': "frame-ancestors 'self'" }); res.end(); });
  const app = await serve(host);
  t.after(app.close);

  const set = await fetch(`${app.url}/set`);
  assert.equal(set.headers.get('content-security-policy'), "default-src 'self'; frame-ancestors 'none'");
  assert.equal(set.headers.get('x-frame-options'), 'DENY', 'the other baseline headers stay');
  const head = await fetch(`${app.url}/head`);
  assert.equal(head.headers.get('content-security-policy'), "frame-ancestors 'self'");
  assert.equal(SECURITY_HEADERS['X-Content-Type-Options'], 'nosniff');
});

test('isAllowedHost: the local names, IP literals and ports', () => {
  const options = { bindHost: 'localhost', env: {} };
  for (const host of ['localhost', 'localhost:4173', 'LOCALHOST:4173', 'app.localhost', '127.0.0.1', '127.0.0.1:4173',
    '[::1]', '[::1]:4173', '192.168.1.20:4173', 'local', 'nas.local', 'my-mac.local:4173']) {
    assert.equal(isAllowedHost(host, options), true, host);
  }
  for (const host of ['evil.example', 'evil.example:4173', 'localhost.evil.example', 'notlocal', 'evil-local',
    '[not-an-ip]', '[::1', '', undefined]) {
    assert.equal(isAllowedHost(host, options), false, String(host));
  }
});

test('isAllowedHost: the BETTER_AUTH_URL host, GEV_ALLOWED_HOSTS and the bind host', () => {
  const env = { BETTER_AUTH_URL: 'https://Staging.Example.com:8443/auth', GEV_ALLOWED_HOSTS: ' eagle.lan , .corp.example,extra.test:9000,, ' };
  const allowed = ['staging.example.com', 'staging.example.com:443', 'eagle.lan:4173', 'corp.example', 'a.b.corp.example', 'extra.test'];
  for (const host of allowed) assert.equal(isAllowedHost(host, { bindHost: 'localhost', env }), true, host);
  for (const host of ['example.com', 'other.example.com', 'xcorp.example', 'eagle.lan.evil']) {
    assert.equal(isAllowedHost(host, { bindHost: 'localhost', env }), false, host);
  }
  assert.equal(isAllowedHost('box.lan', { bindHost: 'box.lan', env: {} }), true, 'the bind host itself (as Vite allows server.host)');
  assert.equal(isAllowedHost('staging.example.com', { bindHost: 'localhost', env: { BETTER_AUTH_URL: 'not a url' } }), false);
});

test('isAllowedHost: a wildcard bind host allows every Host', () => {
  for (const bindHost of ['0.0.0.0', '::']) {
    assert.equal(isAllowedHost('evil.example', { bindHost, env: {} }), true, bindHost);
    assert.equal(isAllowedHost(undefined, { bindHost, env: {} }), true, `${bindHost} without Host`);
  }
});

test('hostAllowlist answers 403 text/plain no-store for a foreign host and passes the allowed ones', async (t) => {
  const env = { BETTER_AUTH_URL: 'https://staging.example.com', GEV_ALLOWED_HOSTS: 'eagle.lan' };
  const host = createMiddlewareHost();
  host.use(securityHeaders());
  host.use(hostAllowlist({ host: '127.0.0.1', env }));
  host.use((_req, res) => res.end('ok'));
  const app = await serve(host);
  t.after(app.close);

  for (const hostHeader of [`localhost:${app.port}`, `127.0.0.1:${app.port}`, `[::1]:${app.port}`, 'mac.local',
    'staging.example.com', `eagle.lan:${app.port}`]) {
    const reply = await getWithHost(app.port, hostHeader);
    assert.equal(reply.status, 200, hostHeader);
    assert.equal(reply.body, 'ok');
  }
  const blocked = await getWithHost(app.port, `evil.example:${app.port}`);
  assert.equal(blocked.status, 403);
  assert.match(blocked.headers['content-type'], /^text\/plain/);
  assert.equal(blocked.headers['cache-control'], 'no-store');
  assert.equal(blocked.headers['x-frame-options'], 'DENY', 'the 403 carries the security headers too');
  assert.doesNotMatch(blocked.body, /evil/, 'the refused host is not echoed');
});

test('hostAllowlist: a 0.0.0.0 bind allows any host; the bind host defaults to env.HOST', async (t) => {
  const open = createMiddlewareHost();
  open.use(hostAllowlist({ env: { HOST: '0.0.0.0' } }));
  open.use((_req, res) => res.end('ok'));
  const closed = createMiddlewareHost();
  closed.use(hostAllowlist({ env: {} }));
  closed.use((_req, res) => res.end('ok'));
  const a = await serve(open);
  const b = await serve(closed);
  t.after(a.close);
  t.after(b.close);

  assert.equal((await getWithHost(a.port, 'evil.example')).status, 200);
  assert.equal((await getWithHost(b.port, 'evil.example')).status, 403);
  assert.equal((await getWithHost(b.port, 'localhost')).status, 200);
});
