// src/data/cctvOpenDataFetch.test.mjs — short timeout + per-host breaker for the
// live open-data CCTV catalog feeds.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  CCTV_FEED_RESPONSE_TIMEOUT_MS,
  CctvFeedSkippedError,
  _cctvFeedBreakerState,
  fetchOpenDataJson,
  resetCctvFeedBreaker,
} from './cctvOpenDataFetch.mjs';
import { loadCaltransSourcesFromOpenData } from './cctvOpenDataSources.mjs';

const FEED = 'https://feed.example.test/list.json?app_key=test-only-key'; // test-only
const json = (body, status = 200) => ({ ok: status < 400, status, json: async () => body });
const hang = () => new Promise(() => {});

beforeEach(() => resetCctvFeedBreaker());

test('the response timeout is ~3 s', () => {
  assert.equal(CCTV_FEED_RESPONSE_TIMEOUT_MS, 3000);
});

test('a host that never answers times out with the label, never the URL', async () => {
  const t0 = Date.now();
  await assert.rejects(
    fetchOpenDataJson(FEED, { label: 'Test feed', fetchImpl: hang, responseTimeoutMs: 30 }),
    (err) => {
      assert.match(err.message, /^Test feed unreachable: Test feed response timed out after 30 ms$/);
      assert.doesNotMatch(err.message, /example\.test|app_key|test-only-key/);
      return true;
    },
  );
  assert.ok(Date.now() - t0 < 1000);
});

test('a stalled body is bounded too', async () => {
  const fetchImpl = async () => ({ ok: true, status: 200, json: hang });
  await assert.rejects(
    fetchOpenDataJson(FEED, { label: 'Test feed', fetchImpl, bodyTimeoutMs: 30 }),
    /Test feed body timed out after 30 ms/,
  );
});

test('the breaker skips a recently failed host without a request, and retries after the cooldown', async () => {
  let clock = 1_000_000;
  const now = () => clock;
  let calls = 0;
  const failing = async () => { calls += 1; throw new Error('connect ECONNREFUSED'); };
  await assert.rejects(fetchOpenDataJson(FEED, { fetchImpl: failing, now }), /unreachable/);
  assert.equal(calls, 1);
  assert.equal(_cctvFeedBreakerState.get('feed.example.test').failures, 1);

  await assert.rejects(fetchOpenDataJson(FEED, { fetchImpl: failing, now }), CctvFeedSkippedError);
  assert.equal(calls, 1, 'a parked host gets no request');

  clock += 60_001; // first rung: 1 min
  const ok = async () => { calls += 1; return json({ fine: true }); };
  assert.deepEqual(await fetchOpenDataJson(FEED, { fetchImpl: ok, now }), { fine: true });
  assert.equal(calls, 2);
  assert.equal(_cctvFeedBreakerState.has('feed.example.test'), false, 'success clears the memory');
});

test('concurrent failures to one host climb the cooldown ladder once', async () => {
  const failing = async () => { throw new Error('timeout'); };
  const urls = [1, 2, 3, 4].map((d) => `https://feed.example.test/d${d}.json`);
  await Promise.allSettled(urls.map((u) => fetchOpenDataJson(u, { fetchImpl: failing })));
  assert.equal(_cctvFeedBreakerState.get('feed.example.test').failures, 1);
});

test('an HTTP error status does not park the host (it answered)', async () => {
  await assert.rejects(fetchOpenDataJson(FEED, { label: 'Test feed', fetchImpl: async () => json({}, 500) }), /^Error: Test feed HTTP 500$/);
  assert.equal(_cctvFeedBreakerState.size, 0);
});

test('Caltrans: every district timing out is skipped and the loader still completes', async (t) => {
  const prev = process.env.CCTV_CALTRANS_DISTRICTS;
  process.env.CCTV_CALTRANS_DISTRICTS = '4,7,11,3';
  const realFetch = globalThis.fetch;
  const lines = [];
  const realWarn = console.warn;
  const realLog = console.log;
  let calls = 0;
  globalThis.fetch = () => { calls += 1; return hang(); };
  console.warn = (...args) => lines.push(args.join(' '));
  console.log = (...args) => lines.push(args.join(' '));
  t.mock.timers.enable({ apis: ['setTimeout'] });
  try {
    const pending = loadCaltransSourcesFromOpenData();
    await new Promise((r) => setImmediate(r));
    t.mock.timers.tick(CCTV_FEED_RESPONSE_TIMEOUT_MS);
    const result = await pending;
    assert.deepEqual(result, [], 'resolves empty instead of hanging the build');
    assert.equal(calls, 4);
    // The next build skips the parked host without a single request.
    const second = await loadCaltransSourcesFromOpenData();
    assert.deepEqual(second, []);
    assert.equal(calls, 4);
    assert.ok(lines.some((l) => /Caltrans D4 skipped: its host failed recently/.test(l)));
    assert.ok(lines.every((l) => !/https?:\/\//.test(l)), 'no URL in any log line');
  } finally {
    t.mock.timers.reset();
    globalThis.fetch = realFetch;
    console.warn = realWarn;
    console.log = realLog;
    if (prev === undefined) delete process.env.CCTV_CALTRANS_DISTRICTS; else process.env.CCTV_CALTRANS_DISTRICTS = prev;
  }
});
