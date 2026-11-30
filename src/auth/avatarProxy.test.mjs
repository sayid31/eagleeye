import test from 'node:test';
import assert from 'node:assert/strict';
import { AVATAR_MAX_BYTES, createAvatarHandler } from './avatarProxy.mjs';
import { createAvatarCache } from './avatarCache.mjs';

const IMAGE = 'https://lh3.googleusercontent.com/a/SECRETTOKEN=s96-c';
const actorOf = (id, ...image) => ({ user: { id, email: `${id}@example.test`, image: image.length ? image[0] : IMAGE } });
const png = () => new Response(new Uint8Array([1, 2, 3, 4]), { status: 200, headers: { 'content-type': 'image/png' } });

function fakeRes() {
  const res = { statusCode: 0, headers: {}, body: undefined, setHeader(k, v) { res.headers[k.toLowerCase()] = String(v); }, end(b) { res.body = b; } };
  return res;
}

function setup({ fetchImpl } = {}) {
  const calls = [];
  const warnings = [];
  const fetchFake = fetchImpl ?? (async () => png());
  const handler = createAvatarHandler({
    fetchImpl: async (url, init) => { calls.push({ url: String(url), init }); return fetchFake(url, init); },
    logger: { warn: (m) => warnings.push(m) },
    cache: createAvatarCache(),
  });
  const call = async (actor, headers = {}, method = 'GET') => {
    const res = fakeRes();
    await handler({ method, url: '/?v=zzzz', headers, gevActor: actor }, res);
    return res;
  };
  return { call, calls, warnings };
}

test('401 without an actor and no upstream call', async () => {
  const { call, calls } = setup();
  const res = await call(undefined);
  assert.equal(res.statusCode, 401);
  assert.equal(res.headers['cache-control'], 'no-store');
  assert.equal(calls.length, 0);
});

test('404 when the stored image is missing or not allowlisted', async () => {
  const { call, calls } = setup();
  for (const image of [null, undefined, 'https://evil.example/a.png', 'http://lh3.googleusercontent.com/a', 'https://lh3.googleusercontent.com@evil.example/a']) {
    assert.equal((await call(actorOf('u1', image))).statusCode, 404);
  }
  assert.equal(calls.length, 0);
});

test('serves bytes with type, nosniff and private cache headers; sizes to s128-c', async () => {
  const { call, calls } = setup();
  const res = await call(actorOf('u1'));
  assert.equal(res.statusCode, 200);
  assert.deepEqual([...res.body], [1, 2, 3, 4]);
  assert.equal(res.headers['content-type'], 'image/png');
  assert.equal(res.headers['x-content-type-options'], 'nosniff');
  assert.equal(res.headers['cache-control'], 'private, max-age=86400');
  assert.match(res.headers.etag, /^"[0-9a-f]{16}"$/);
  assert.equal(calls[0].url, 'https://lh3.googleusercontent.com/a/SECRETTOKEN=s128-c');
  assert.equal(calls[0].init.redirect, 'error');
});

test('serves only the requesting user own image; a query cannot redirect it', async () => {
  const { call, calls } = setup({
    fetchImpl: async (url) => new Response(new TextEncoder().encode(String(url).includes('ALICE') ? 'A' : 'B'), { headers: { 'content-type': 'image/png' } }),
  });
  const alice = await call(actorOf('alice', 'https://lh3.googleusercontent.com/a/ALICE=s96-c'));
  const bob = await call(actorOf('bob', 'https://lh3.googleusercontent.com/a/BOB=s96-c'));
  assert.equal(Buffer.from(alice.body).toString(), 'A');
  assert.equal(Buffer.from(bob.body).toString(), 'B');
  assert.deepEqual(calls.map((c) => c.url.includes('ALICE')), [true, false]);
  // Same image URL on two accounts must not share a cache entry.
  const { call: call2, calls: calls2 } = setup();
  await call2(actorOf('x1'));
  await call2(actorOf('x2'));
  assert.equal(calls2.length, 2);
});

test('a cache hit makes no second upstream call; ETag gives 304', async () => {
  const { call, calls } = setup();
  const first = await call(actorOf('u1'));
  const second = await call(actorOf('u1'));
  assert.equal(calls.length, 1);
  assert.equal(second.headers.etag, first.headers.etag);
  const revalidated = await call(actorOf('u1'), { 'if-none-match': first.headers.etag });
  assert.equal(revalidated.statusCode, 304);
  assert.equal(revalidated.body, undefined);
  assert.equal(calls.length, 1);
});

test('non-image content-type is 502', async () => {
  const { call } = setup({ fetchImpl: async () => new Response('<svg/>', { headers: { 'content-type': 'image/svg+xml' } }) });
  assert.equal((await call(actorOf('u1'))).statusCode, 502);
  const html = setup({ fetchImpl: async () => new Response('<html>', { headers: { 'content-type': 'text/html' } }) });
  assert.equal((await html.call(actorOf('u1'))).statusCode, 502);
});

test('a body over the cap is 502 (declared and streamed)', async () => {
  const big = new Uint8Array(AVATAR_MAX_BYTES + 1);
  const streamed = setup({ fetchImpl: async () => new Response(big, { headers: { 'content-type': 'image/png' } }) });
  assert.equal((await streamed.call(actorOf('u1'))).statusCode, 502);
  const declared = setup({ fetchImpl: async () => new Response(new Uint8Array(4), { headers: { 'content-type': 'image/png', 'content-length': String(AVATAR_MAX_BYTES + 1) } }) });
  assert.equal((await declared.call(actorOf('u1'))).statusCode, 502);
  const ok = setup({ fetchImpl: async () => new Response(new Uint8Array(AVATAR_MAX_BYTES), { headers: { 'content-type': 'image/png' } }) });
  assert.equal((await ok.call(actorOf('u1'))).statusCode, 200);
});

test('timeout and refused redirect are 502; the error body and log carry no URL, token or email', async () => {
  const timeout = setup({ fetchImpl: async () => { throw new DOMException(`timed out fetching ${IMAGE}`, 'TimeoutError'); } });
  const res = await timeout.call(actorOf('u1'));
  assert.equal(res.statusCode, 502);
  assert.equal(res.headers['cache-control'], 'no-store');
  const redirect = setup({ fetchImpl: async () => { throw new TypeError(`redirect mode is error: ${IMAGE}`); } });
  const refused = await redirect.call(actorOf('u2'));
  assert.equal(refused.statusCode, 502);
  for (const [r, s] of [[res, timeout], [refused, redirect]]) {
    assert.doesNotMatch(r.body, /googleusercontent|SECRETTOKEN|example\.test/);
    assert.ok(s.warnings.length === 1);
    assert.doesNotMatch(s.warnings.join(' '), /googleusercontent|SECRETTOKEN|example\.test/);
    assert.match(s.warnings[0], /user=u[12]/);
  }
  assert.equal(redirect.calls[0].init.redirect, 'error');
});

test('an upstream 3xx or 5xx is 502, and a failure is remembered briefly', async () => {
  const { call, calls } = setup({ fetchImpl: async () => new Response(null, { status: 302, headers: { location: 'https://evil.example/' } }) });
  assert.equal((await call(actorOf('u1'))).statusCode, 502);
  assert.equal((await call(actorOf('u1'))).statusCode, 502);
  assert.equal(calls.length, 1);
});

test('only GET and HEAD are accepted', async () => {
  const { call, calls } = setup();
  assert.equal((await call(actorOf('u1'), {}, 'POST')).statusCode, 405);
  assert.equal(calls.length, 0);
});
