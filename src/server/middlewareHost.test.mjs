import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';

import { createMiddlewareHost } from './middlewareHost.mjs';

/** Serve `host` on an ephemeral port; returns `{ url, close }`. */
async function serve(host) {
  const server = http.createServer((req, res) => host.handle(req, res));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  return {
    url: `http://127.0.0.1:${port}`,
    close: () => new Promise((resolve) => { server.closeAllConnections?.(); server.close(resolve); }),
  };
}

/** Capture console.error lines for the duration of `fn`. */
async function withErrorLog(fn) {
  const lines = [];
  const original = console.error;
  console.error = (...args) => { lines.push(args.map(String).join(' ')); };
  try { return { result: await fn(), lines }; } finally { console.error = original; }
}

test('strips the route prefix for the handler, restores it for the next layer, sets originalUrl once', async (t) => {
  const host = createMiddlewareHost();
  const seen = [];
  host.use('/api/foo', (req, _res, next) => { seen.push(['mounted', req.url, req.originalUrl]); next(); });
  host.use((req, res) => { seen.push(['root', req.url, req.originalUrl]); res.end('ok'); });
  const app = await serve(host);
  t.after(app.close);

  const reply = await fetch(`${app.url}/api/foo/bar?x=1`);
  assert.equal(await reply.text(), 'ok');
  assert.deepEqual(seen, [
    ['mounted', '/bar?x=1', '/api/foo/bar?x=1'],
    ['root', '/api/foo/bar?x=1', '/api/foo/bar?x=1'],
  ]);

  seen.length = 0;
  await (await fetch(`${app.url}/api/foo?x=1`)).text();
  assert.deepEqual(seen[0], ['mounted', '/?x=1', '/api/foo?x=1'], 'an exact match still hands the handler a leading slash');
  assert.deepEqual(seen[1], ['root', '/api/foo?x=1', '/api/foo?x=1'], 'the added slash is removed again');
});

test('matches only at a / . or end boundary, case-insensitively; a trailing slash on the route is ignored', async (t) => {
  const host = createMiddlewareHost();
  host.use('/api/foo/', (req, res) => res.end(`foo:${req.url}`));
  const app = await serve(host);
  t.after(app.close);

  assert.equal(await (await fetch(`${app.url}/api/foo`)).text(), 'foo:/');
  assert.equal(await (await fetch(`${app.url}/API/Foo/x`)).text(), 'foo:/x');
  assert.equal(await (await fetch(`${app.url}/api/foo.json`)).text(), 'foo:/.json');
  const miss = await fetch(`${app.url}/api/foobar`);
  assert.equal(miss.status, 404, '/api/foo must not serve /api/foobar');
});

test('runs handlers in registration order and next() chains through them', async (t) => {
  const host = createMiddlewareHost();
  const order = [];
  host.use((_req, _res, next) => { order.push('a'); next(); });
  host.use('/x', (_req, _res, next) => { order.push('b'); next(); });
  host.use('/y', () => { order.push('never'); });
  host.use((_req, res) => { order.push('c'); res.end(order.join(',')); });
  const app = await serve(host);
  t.after(app.close);

  assert.equal(await (await fetch(`${app.url}/x/1`)).text(), 'a,b,c');
});

test('use() returns the host, mounts a sub-app, and rejects a non-function', () => {
  const host = createMiddlewareHost();
  const sub = createMiddlewareHost();
  assert.equal(host.use('/sub', sub), host);
  assert.throws(() => host.use('/bad', 'nope'), /not a function/);
});

test('a sub-app sees its own stripped prefix and falls back to the parent chain', async (t) => {
  const host = createMiddlewareHost();
  const sub = createMiddlewareHost();
  sub.use('/inner', (req, res) => res.end(`inner:${req.url}`));
  host.use('/outer', sub);
  host.use((req, res) => res.end(`parent:${req.url}`));
  const app = await serve(host);
  t.after(app.close);

  assert.equal(await (await fetch(`${app.url}/outer/inner/z`)).text(), 'inner:/z');
  assert.equal(await (await fetch(`${app.url}/outer/other`)).text(), 'parent:/outer/other');
});

test('next(err) skips normal handlers and reaches the 4-argument error handler', async (t) => {
  const host = createMiddlewareHost();
  const order = [];
  host.use((_req, _res, next) => { order.push('fail'); next(new Error('boom')); });
  host.use((_req, _res, next) => { order.push('skipped'); next(); });
  // Four parameters: Connect detects error handlers by arity.
  host.use((err, _req, res, _next) => { order.push(`handler:${err.message}`); res.statusCode = 502; res.end('handled'); });
  const app = await serve(host);
  t.after(app.close);

  const reply = await fetch(`${app.url}/any`);
  assert.equal(reply.status, 502);
  assert.equal(await reply.text(), 'handled');
  assert.deepEqual(order, ['fail', 'handler:boom']);
});

test('an error handler is skipped while no error is pending', async (t) => {
  const host = createMiddlewareHost();
  // Four parameters: arity 4 marks an error handler.
  host.use((_err, _req, res, _next) => res.end('wrong'));
  host.use((_req, res) => res.end('normal'));
  const app = await serve(host);
  t.after(app.close);

  assert.equal(await (await fetch(`${app.url}/`)).text(), 'normal');
});

test('an async rejection becomes a generic 500 that leaks neither message nor stack', async (t) => {
  const host = createMiddlewareHost();
  host.use('/api/leaky', async () => { throw new Error('secret-detail-123'); });
  const app = await serve(host);
  t.after(app.close);

  const { result: reply, lines } = await withErrorLog(async () => {
    const r = await fetch(`${app.url}/api/leaky/path?token=abc`);
    return { status: r.status, type: r.headers.get('content-type'), cache: r.headers.get('cache-control'), body: await r.text() };
  });
  assert.equal(reply.status, 500);
  assert.match(reply.type, /^text\/plain/);
  assert.equal(reply.cache, 'no-store');
  assert.equal(reply.body, 'Internal server error');
  assert.doesNotMatch(reply.body, /secret-detail|at /);
  assert.equal(lines.length, 1);
  assert.match(lines[0], /GET \/api\/leaky\/path \(route \/api\/leaky\)/, 'logs method, path and route');
  assert.doesNotMatch(lines[0], /token=abc/, 'the query string is not logged');
});

test('a sync throw becomes a generic 500', async (t) => {
  const host = createMiddlewareHost();
  host.use('/sync', () => { throw new Error('sync boom'); });
  const app = await serve(host);
  t.after(app.close);

  const { result, lines } = await withErrorLog(async () => {
    const reply = await fetch(`${app.url}/sync`);
    return [reply.status, await reply.text()];
  });
  assert.deepEqual(result, [500, 'Internal server error']);
  assert.equal(lines.length, 1);
  assert.match(lines[0], /GET \/sync \(route \/sync\).*sync boom/s);
});

test('a rejected async error handler is routed on as the new error', async (t) => {
  const host = createMiddlewareHost();
  host.use('/chain', (_req, _res, next) => next(new Error('first')));
  // Four parameters: arity 4 marks an error handler.
  host.use(async (_err, _req, _res, _next) => { throw new Error('second'); });
  const app = await serve(host);
  t.after(app.close);

  const { result, lines } = await withErrorLog(async () => {
    const reply = await fetch(`${app.url}/chain`);
    return [reply.status, await reply.text()];
  });
  assert.deepEqual(result, [500, 'Internal server error']);
  assert.equal(lines.length, 1);
  assert.match(lines[0], /\(route \/chain\).*second/s, 'logged with the route where the error began');
});

test('the final 404 goes through onNotFound; the default is the login guard\'s plain 404', async (t) => {
  const calls = [];
  const custom = createMiddlewareHost({ onNotFound: (req, res) => { calls.push(req.originalUrl); res.statusCode = 404; res.end('custom'); } });
  custom.use('/api/x', (_req, _res, next) => next());
  const plain = createMiddlewareHost();
  const a = await serve(custom);
  const b = await serve(plain);
  t.after(a.close);
  t.after(b.close);

  const one = await fetch(`${a.url}/api/x/y`);
  assert.equal(one.status, 404);
  assert.equal(await one.text(), 'custom');
  assert.deepEqual(calls, ['/api/x/y']);

  const two = await fetch(`${b.url}/nothing`);
  assert.equal(two.status, 404);
  assert.equal(two.headers.get('cache-control'), 'no-store');
  assert.equal(await two.text(), 'Not found');
});

test('never writes after the response started: no 404 after end, socket cut after a started 500', async (t) => {
  let notFoundCalls = 0;
  const host = createMiddlewareHost({ onNotFound: (_req, res) => { notFoundCalls += 1; res.end('late'); } });
  host.use('/ended', (_req, res, next) => { res.end('done'); next(); });
  host.use('/started', (_req, res, next) => { res.writeHead(200); res.write('partial'); next(new Error('mid-stream')); });
  host.use('/twice', (_req, res, next) => { next(); next(new Error('again')); });
  host.use('/twice', (_req, res) => res.end('once'));
  const app = await serve(host);
  t.after(app.close);

  const { result, lines } = await withErrorLog(async () => {
    const ended = await fetch(`${app.url}/ended`);
    const endedBody = await ended.text();
    // The socket is destroyed: fetch fails either before the headers or while reading the body.
    const startedOutcome = await fetch(`${app.url}/started`)
      .then((reply) => reply.text().then((body) => `${reply.status}:${body}`))
      .then((seen) => seen, () => 'cut');
    const twice = await (await fetch(`${app.url}/twice`)).text();
    return { endedStatus: ended.status, endedBody, startedOutcome, twice };
  });
  assert.equal(result.endedStatus, 200);
  assert.equal(result.endedBody, 'done');
  assert.equal(notFoundCalls, 0, 'onNotFound is not called once the response has ended');
  assert.equal(result.startedOutcome, 'cut', 'a response that already started is cut, never completed with a 500 body');
  assert.equal(result.twice, 'once', 'a second next() from the same layer is ignored');
  assert.ok(lines.some((line) => /mid-stream/.test(line)));
  assert.ok(lines.some((line) => /error after next\(\) on GET \/twice.*again/s.test(line)), 'the ignored second next(err) is still logged');
});
