import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';

import { diskAssetSource, embeddedAssetSource } from './assetSource.mjs';
import { createMiddlewareHost } from './middlewareHost.mjs';
import { staticAssetServer } from './staticAssetServer.mjs';
import {
  CACHE_IMMUTABLE, CACHE_NO_STORE, CACHE_REVALIDATE, negotiateEncoding, requestAssetPath,
} from './staticAssetPolicy.mjs';

const FAKE_TOKEN = 'test-cesium-token'; // test-only
const BIG_JS = `export const rows = [${Array.from({ length: 400 }, (_, i) => `'row-${i}'`).join(',')}];\n`;
const PAGE = (title) => `<!doctype html><html><head><title>${title}</title></head><body>${'<p>x</p>'.repeat(200)}</body></html>`;

/** Fixture dist on disk; `.env` and `.git/config` sit inside it and must never be served. */
function makeDist(t) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gev-static-'));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const dist = path.join(tmp, 'dist');
  const files = {
    'index.html': PAGE('map'),
    'login.html': PAGE('login'),
    'assets/app-abc123.js': BIG_JS,
    'cesium/Cesium.js': BIG_JS,
    'cesium/Widgets/widgets.css': 'a{b:c}',
    'models/plane.glb': Buffer.alloc(2048, 7),
    'data/dams.geojsonl': `${'{"type":"Feature"}\n'.repeat(100)}`,
    'logo.png': Buffer.alloc(2048, 1),
    'decoder.wasm': Buffer.alloc(4096, 0),
    'blob.bin': 'raw',
    '.env': `CESIUM_ION_TOKEN=${FAKE_TOKEN}\n`,
    '.git/config': '[core]',
  };
  for (const [rel, body] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dist, rel)), { recursive: true });
    fs.writeFileSync(path.join(dist, rel), body);
  }
  fs.writeFileSync(path.join(tmp, 'secret.txt'), 'outside');
  return dist;
}

/** Serve the static middleware behind a middlewareHost (whose 404 is the login guard's). */
async function serve(t, options) {
  const host = createMiddlewareHost();
  host.use(staticAssetServer(options));
  const server = http.createServer((req, res) => host.handle(req, res));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise((resolve) => { server.closeAllConnections?.(); server.close(resolve); }));
  const { port } = server.address();
  /** Raw request (no automatic decompression); `rawPath` is sent exactly as given. */
  return (rawPath, { method = 'GET', headers = {} } = {}) => new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, path: rawPath, method, headers }, (res) => {
      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
      res.on('error', reject);
    });
    req.on('error', reject);
    req.end();
  });
}

async function diskApp(t, env = {}) {
  return serve(t, { source: diskAssetSource(makeDist(t)), env });
}

test('MIME types come from the explicit table, with an octet-stream fallback', async (t) => {
  const get = await diskApp(t);
  const expected = {
    '/index.html': 'text/html; charset=utf-8',
    '/assets/app-abc123.js': 'text/javascript; charset=utf-8',
    '/cesium/Widgets/widgets.css': 'text/css; charset=utf-8',
    '/models/plane.glb': 'model/gltf-binary',
    '/data/dams.geojsonl': 'application/x-ndjson; charset=utf-8',
    '/logo.png': 'image/png',
    '/decoder.wasm': 'application/wasm',
    '/blob.bin': 'application/octet-stream',
  };
  for (const [url, type] of Object.entries(expected)) {
    const reply = await get(url);
    assert.equal(reply.status, 200, url);
    assert.equal(reply.headers['content-type'], type, url);
  }
});

test('cache classes: assets immutable, other files 1 h + ETag, html no-store without ETag', async (t) => {
  const get = await diskApp(t);
  const immutable = await get('/assets/app-abc123.js');
  assert.equal(immutable.headers['cache-control'], CACHE_IMMUTABLE);
  for (const url of ['/cesium/Cesium.js', '/models/plane.glb', '/logo.png']) {
    const reply = await get(url);
    assert.equal(reply.headers['cache-control'], CACHE_REVALIDATE, url);
    assert.match(reply.headers.etag, /^"[0-9a-f]{32}"$/, url);
  }
  const page = await get('/index.html');
  assert.equal(page.headers['cache-control'], CACHE_NO_STORE);
  assert.equal(page.headers.etag, undefined);
});

test('a matching If-None-Match (single, list, weak, encoded variant or *) answers 304', async (t) => {
  const get = await diskApp(t);
  const first = await get('/models/plane.glb');
  const tag = first.headers.etag;
  for (const ifNoneMatch of [tag, `"nope", ${tag}`, `W/${tag}`, `${tag.slice(0, -1)}-br"`, '*']) {
    const reply = await get('/models/plane.glb', { headers: { 'if-none-match': ifNoneMatch } });
    assert.equal(reply.status, 304, ifNoneMatch);
    assert.equal(reply.body.length, 0);
    assert.equal(reply.headers.etag, tag);
    assert.equal(reply.headers['cache-control'], CACHE_REVALIDATE);
  }
  assert.equal((await get('/models/plane.glb', { headers: { 'if-none-match': '"other"' } })).status, 200);
  const page = await get('/index.html', { headers: { 'if-none-match': '*' } });
  assert.equal(page.status, 200, 'html never answers 304');
});

test('HEAD sends the GET headers without a body', async (t) => {
  const get = await diskApp(t);
  for (const headers of [{}, { 'accept-encoding': 'br' }]) {
    const full = await get('/cesium/Cesium.js', { headers });
    const head = await get('/cesium/Cesium.js', { method: 'HEAD', headers });
    assert.equal(head.status, 200);
    assert.equal(head.body.length, 0);
    for (const name of ['content-type', 'content-length', 'content-encoding', 'cache-control', 'etag', 'vary']) {
      assert.equal(head.headers[name], full.headers[name], name);
    }
    assert.equal(Number(full.headers['content-length']), full.body.length);
  }
});

test('br is preferred, gzip next, identity otherwise; bytes decompress to the original', async (t) => {
  const get = await diskApp(t);
  const original = Buffer.from(BIG_JS);
  const cases = [
    ['gzip, deflate, br', 'br', zlib.brotliDecompressSync],
    ['gzip, br;q=0', 'gzip', zlib.gunzipSync],
    ['*', 'gzip', zlib.gunzipSync],
    ['identity', undefined, (b) => b],
    [undefined, undefined, (b) => b],
  ];
  for (const [acceptEncoding, encoding, decode] of cases) {
    const headers = acceptEncoding ? { 'accept-encoding': acceptEncoding } : {};
    for (let round = 0; round < 2; round += 1) { // second round is served from the memo
      const reply = await get('/cesium/Cesium.js', { headers });
      assert.equal(reply.headers['content-encoding'], encoding, String(acceptEncoding));
      assert.equal(reply.headers.vary, 'Accept-Encoding');
      assert.equal(Number(reply.headers['content-length']), reply.body.length);
      assert.deepEqual(decode(reply.body), original);
      if (encoding) assert.ok(reply.body.length < original.length, 'compressed is smaller');
      if (encoding) assert.match(reply.headers.etag, new RegExp(`-${encoding}"$`), 'each encoding has its own tag');
    }
  }
  const wasm = await get('/decoder.wasm', { headers: { 'accept-encoding': 'gzip' } });
  assert.deepEqual(zlib.gunzipSync(wasm.body), Buffer.alloc(4096, 0));
  const geo = await get('/data/dams.geojsonl', { headers: { 'accept-encoding': 'br' } });
  assert.equal(geo.headers['content-encoding'], 'br');
});

test('compression runs off the event loop, once for concurrent first requests', async (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gev-static-big-'));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  // ~4 MB of varied, compressible JS: long enough that brotli outlasts one loop turn.
  const big = Array.from({ length: 120000 }, (_, i) => `export const v${i} = ${(i * 7919) % 100003};`).join('\n');
  fs.mkdirSync(path.join(tmp, 'cesium'), { recursive: true });
  fs.writeFileSync(path.join(tmp, 'cesium', 'Big.js'), big);

  const original = zlib.brotliCompress;
  let calls = 0;
  const loopTurned = [];
  zlib.brotliCompress = (bytes, options, done) => {
    calls += 1;
    let turned = false;
    setImmediate(() => { turned = true; });
    return original(bytes, options, (error, out) => { loopTurned.push(turned); done(error, out); });
  };
  t.after(() => { zlib.brotliCompress = original; });

  const get = await serve(t, { source: diskAssetSource(tmp), env: {} });
  const headers = { 'accept-encoding': 'br' };
  const [first, second] = await Promise.all([get('/cesium/Big.js', { headers }), get('/cesium/Big.js', { headers })]);
  assert.equal(calls, 1, 'two concurrent first requests share one compression');
  assert.deepEqual(loopTurned, [true], 'a setImmediate tick fired while brotli ran');
  for (const reply of [first, second]) {
    assert.equal(reply.headers['content-encoding'], 'br');
    assert.equal(zlib.brotliDecompressSync(reply.body).toString(), big);
  }
  await get('/cesium/Big.js', { headers });
  assert.equal(calls, 1, 'a later request is served from the memo');
});

test('small files and non-compressible types are sent as-is, without Vary', async (t) => {
  const get = await diskApp(t);
  for (const url of ['/cesium/Widgets/widgets.css', '/logo.png', '/models/plane.glb']) {
    const reply = await get(url, { headers: { 'accept-encoding': 'br, gzip' } });
    assert.equal(reply.headers['content-encoding'], undefined, url);
    assert.equal(reply.headers.vary, undefined, url);
  }
  const off = await serve(t, { source: diskAssetSource(makeDist(t)), env: {}, compress: false });
  assert.equal((await off('/cesium/Cesium.js', { headers: { 'accept-encoding': 'br' } })).headers['content-encoding'], undefined);
});

test('html gets the client env on every request; the token only on index.html', async (t) => {
  const env = { CESIUM_ION_TOKEN: FAKE_TOKEN };
  const get = await diskApp(t, env);

  const map = (await get('/index.html')).body.toString();
  assert.match(map, /<head><script>globalThis\.__GEV_CLIENT_ENV__=\{/);
  assert.ok(map.includes(FAKE_TOKEN), 'the map page carries the token');
  assert.ok(map.includes('"GOOGLE_MAPS_PROXY_AVAILABLE":false'));

  const login = (await get('/login.html')).body.toString();
  assert.ok(login.includes('__GEV_CLIENT_ENV__'));
  assert.ok(!login.includes(FAKE_TOKEN), 'other pages never see the token');

  env.GOOGLE_MAPS_API_KEY = 'test-google-key'; // test-only; changes at runtime are picked up
  const later = (await get('/index.html')).body.toString();
  assert.ok(later.includes('"GOOGLE_MAPS_PROXY_AVAILABLE":true'));
  assert.ok(!later.includes('test-google-key'), 'the Google key itself never reaches the page');

  const gz = await get('/index.html', { headers: { 'accept-encoding': 'gzip' } });
  assert.equal(gz.headers['content-encoding'], 'gzip');
  assert.equal(Number(gz.headers['content-length']), gz.body.length);
  assert.ok(zlib.gunzipSync(gz.body).toString().includes(FAKE_TOKEN));
});

test('traversal, encoded separators, NUL, dotfiles and directories fall through to the 404 policy', async (t) => {
  const get = await diskApp(t);
  const refused = [
    '/../secret.txt', '/cesium/../../secret.txt', '/%2e%2e/secret.txt', '/cesium/..%2f..%2fsecret.txt',
    '/cesium%2FCesium.js', '/cesium%5cCesium.js', '/cesium\\Cesium.js', '/index.html%00', '/%E0%A4%A',
    '/.env', '/%2eenv', '/.git/config', '/cesium/.', '//index.html', '/cesium/', '/cesium', '/', '/missing.js',
  ];
  for (const url of refused) {
    const reply = await get(url);
    assert.equal(reply.status, 404, url);
    assert.equal(reply.body.toString(), 'Not found', url);
    assert.ok(!reply.body.toString().includes(FAKE_TOKEN), url);
  }
  const query = await get('/cesium/Cesium.js?v=1&x=../../.env#frag');
  assert.equal(query.status, 200, 'the query string is ignored');
});

test('methods other than GET and HEAD go to next', async (t) => {
  const get = await diskApp(t);
  for (const method of ['POST', 'PUT', 'DELETE', 'OPTIONS']) {
    assert.equal((await get('/index.html', { method })).status, 404, method);
  }
});

test('embedded source: blob type is the fallback for unknown extensions; dotfiles stay hidden', async (t) => {
  const get = await serve(t, {
    env: { CESIUM_ION_TOKEN: FAKE_TOKEN },
    source: embeddedAssetSource({
      embeddedFiles: [
        new File([PAGE('map')], 'dist/index.html', { type: 'text/html;charset=utf-8' }),
        new File(['{}'], 'dist/site.webmanifest', { type: 'application/manifest+json' }),
        new File([`CESIUM_ION_TOKEN=${FAKE_TOKEN}`], 'dist/.env'),
      ],
    }),
  });
  assert.equal((await get('/site.webmanifest')).headers['content-type'], 'application/manifest+json');
  assert.ok((await get('/index.html')).body.toString().includes('__GEV_CLIENT_ENV__'));
  assert.equal((await get('/.env')).status, 404);
});

test('a read failure becomes a generic 500 through the host', async (t) => {
  const get = await serve(t, { env: {}, source: { get: async () => { throw new Error('disk gone'); } } });
  const lines = [];
  const original = console.error;
  console.error = (...args) => { lines.push(args.map(String).join(' ')); };
  let reply;
  try { reply = await get('/cesium/Cesium.js?secret=1'); } finally { console.error = original; }
  assert.equal(reply.status, 500);
  assert.equal(reply.body.toString(), 'Internal server error');
  assert.ok(lines.some((line) => line.includes('Static asset /cesium/Cesium.js failed: disk gone')));
  assert.ok(!lines.some((line) => line.includes('secret=1')), 'the query is never logged');
});

test('policy helpers: path normalization and encoding negotiation', () => {
  assert.equal(requestAssetPath('/cesium/Workers/a%20b.js?x'), 'cesium/Workers/a b.js');
  assert.equal(requestAssetPath('/%252e%252e/x'), '%2e%2e/x', 'decoded exactly once');
  assert.equal(requestAssetPath('cesium/Cesium.js'), null, 'must start with /');
  assert.equal(negotiateEncoding(['gzip', 'br']), 'br');
  assert.equal(negotiateEncoding('br;q=0, gzip;q=0'), 'identity');
  assert.equal(negotiateEncoding('BR;q=0.5'), 'br');
  assert.throws(() => staticAssetServer({}), /source\.get is required/);
});
