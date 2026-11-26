import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createCctvUpstreamFetch } from './cctvUpstreamFetch.mjs';
import { fetchCctvImageFromUpstream } from './cctvFrameFetch.mjs';

// test-only placeholder host (cctvUrlLeak.test.mjs)
const URL_ = 'https://cam.example.test/still.jpg';

const recordingFetch = () => {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, init });
    return new Response(new Uint8Array([1, 2]), { headers: { 'content-type': 'image/jpeg' } });
  };
  return { calls, fetchImpl };
};

test('passes tls.ca when intermediates are installed, keeping the caller init', async () => {
  const { calls, fetchImpl } = recordingFetch();
  const tls = { ca: ['default-root', 'intermediate'] };
  const fetchUpstream = createCctvUpstreamFetch({ fetchImpl, tlsOptions: () => tls });
  const signal = AbortSignal.timeout(1000);
  await fetchUpstream(URL_, { headers: { 'User-Agent': 'ua' }, signal });
  assert.equal(calls[0].url, URL_);
  assert.equal(calls[0].init.tls, tls);
  assert.deepEqual(calls[0].init.headers, { 'User-Agent': 'ua' });
  assert.equal(calls[0].init.signal, signal);
  await fetchUpstream(URL_);
  assert.deepEqual(calls[1].init, { tls });
});

test('omits tls when no intermediate is installed (Node and Bun see the same init)', async () => {
  const { calls, fetchImpl } = recordingFetch();
  const fetchUpstream = createCctvUpstreamFetch({ fetchImpl, tlsOptions: () => undefined });
  const init = { headers: { A: '1' }, redirect: 'manual' };
  await fetchUpstream(URL_, init);
  assert.equal(calls[0].init, init, 'the caller init is passed through untouched');
  assert.equal('tls' in calls[0].init, false);
});

test('a caller-supplied tls option is never overwritten', async () => {
  const { calls, fetchImpl } = recordingFetch();
  const own = { rejectUnauthorized: true };
  await createCctvUpstreamFetch({ fetchImpl, tlsOptions: () => ({ ca: ['x'] }) })(URL_, { tls: own });
  assert.equal(calls[0].init.tls, own);
});

test('the options are read per call, so an install after startup still applies', async () => {
  const { calls, fetchImpl } = recordingFetch();
  let installed;
  const fetchUpstream = createCctvUpstreamFetch({ fetchImpl, tlsOptions: () => installed });
  await fetchUpstream(URL_);
  installed = { ca: ['late'] };
  await fetchUpstream(URL_);
  assert.equal('tls' in calls[0].init, false);
  assert.deepEqual(calls[1].init.tls, { ca: ['late'] });
});

test('the default fetch is the global one, looked up per call', async () => {
  const original = globalThis.fetch;
  const seen = [];
  globalThis.fetch = async (url, init) => { seen.push({ url, init }); return new Response('x'); };
  try {
    await createCctvUpstreamFetch({ tlsOptions: () => undefined })(URL_, { method: 'HEAD' });
  } finally {
    globalThis.fetch = original;
  }
  assert.deepEqual(seen, [{ url: URL_, init: { method: 'HEAD' } }]);
});

test('frame fetch still honours an injected fetchImpl (its default is the shared upstream fetch)', async () => {
  const { calls, fetchImpl } = recordingFetch();
  const frame = await fetchCctvImageFromUpstream(URL_, { fetchImpl });
  assert.equal(frame.ok, true);
  assert.equal(frame.contentType, 'image/jpeg');
  assert.equal(calls.length, 1);
});
