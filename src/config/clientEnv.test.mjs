import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { transformWithEsbuild } from 'vite';
import {
  CLIENT_ENV_GLOBAL,
  clientEnvDefines,
  clientEnvPayload,
  googleMapsProxyAvailable,
  injectClientEnv,
  serializeClientEnv,
} from './clientEnv.mjs';

// Values below are test-only fixtures, never real credentials.
const FAKE_ENV = Object.freeze({
  CESIUM_ION_TOKEN: 'test-cesium-token-1',
  GOOGLE_MAPS_API_KEY: 'test-google-key-1',
  OPENAI_API_KEY: 'test-openai-key-1',
});

/** vite.config.js:412-417 on b15a75ffa, copied verbatim as the reference. */
function todaysDefines(env, APP_VERSION) {
  return {
    'import.meta.env.GOOGLE_MAPS_PROXY_AVAILABLE': JSON.stringify(Boolean(String(env.GOOGLE_MAPS_API_KEY ?? '').trim())),
    'import.meta.env.CESIUM_ION_TOKEN': JSON.stringify(env.CESIUM_ION_TOKEN),
    'import.meta.env.GEV_APP_VERSION': JSON.stringify(APP_VERSION),
  };
}

const HTML = '<!doctype html>\n<html lang="en">\n<head>\n  <meta charset="utf-8">\n</head>\n<body><header>x</header></body>\n</html>\n';

test('inline defines equal today\'s vite.config.js values', () => {
  const envs = [FAKE_ENV, {}, { GOOGLE_MAPS_API_KEY: '   ', CESIUM_ION_TOKEN: '' }, { GOOGLE_MAPS_API_KEY: ' k ' }];
  for (const env of envs) {
    for (const appVersion of ['1.2.3', undefined]) {
      assert.deepEqual(clientEnvDefines(env, { appVersion }), todaysDefines(env, appVersion));
      assert.deepEqual(clientEnvDefines(env, { runtime: false, appVersion }), todaysDefines(env, appVersion));
    }
  }
  assert.equal(clientEnvDefines(FAKE_ENV, { appVersion: '1.2.3' })['import.meta.env.CESIUM_ION_TOKEN'], '"test-cesium-token-1"');
  assert.equal(clientEnvDefines({}, {})['import.meta.env.CESIUM_ION_TOKEN'], undefined, 'unset stays undefined, as today');
});

test('the defines keep the same keys in both modes', () => {
  assert.deepEqual(
    Object.keys(clientEnvDefines(FAKE_ENV, { runtime: true })).sort(),
    Object.keys(clientEnvDefines(FAKE_ENV, { runtime: false })).sort(),
  );
});

test('runtime defines contain no key values, only globalThis member expressions', () => {
  const defines = clientEnvDefines(FAKE_ENV, { runtime: true, appVersion: '1.2.3' });
  const serialized = JSON.stringify(defines);
  for (const value of Object.values(FAKE_ENV)) assert.equal(serialized.includes(value), false);
  assert.equal(defines['import.meta.env.CESIUM_ION_TOKEN'], 'globalThis.__GEV_CLIENT_ENV__.CESIUM_ION_TOKEN');
  assert.equal(defines['import.meta.env.GOOGLE_MAPS_PROXY_AVAILABLE'], 'globalThis.__GEV_CLIENT_ENV__.GOOGLE_MAPS_PROXY_AVAILABLE');
  assert.equal(defines['import.meta.env.GEV_APP_VERSION'], '"1.2.3"', 'the version stays baked in');
  assert.equal(CLIENT_ENV_GLOBAL, '__GEV_CLIENT_ENV__');
});

test('esbuild (through Vite) accepts the member-expression define values', async () => {
  const source = [
    'export const token = import.meta.env.CESIUM_ION_TOKEN;',
    'export const google = import.meta.env.GOOGLE_MAPS_PROXY_AVAILABLE;',
    'export const version = import.meta.env.GEV_APP_VERSION;',
  ].join('\n');
  const define = clientEnvDefines(FAKE_ENV, { runtime: true, appVersion: '1.2.3' });
  const { code } = await transformWithEsbuild(source, 'probe.js', { define, format: 'esm' });
  assert.match(code, /token = globalThis\.__GEV_CLIENT_ENV__\.CESIUM_ION_TOKEN;/);
  assert.match(code, /google = globalThis\.__GEV_CLIENT_ENV__\.GOOGLE_MAPS_PROXY_AVAILABLE;/);
  assert.match(code, /version = "1\.2\.3";/);
  assert.equal(code.includes('test-cesium-token-1'), false);
});

test('the Google boolean is computed as vite.config.js computes it', () => {
  assert.equal(googleMapsProxyAvailable({ GOOGLE_MAPS_API_KEY: 'test-google-key-2' }), true);
  assert.equal(googleMapsProxyAvailable({ GOOGLE_MAPS_API_KEY: '  ' }), false);
  assert.equal(googleMapsProxyAvailable({ GOOGLE_MAPS_API_KEY: '' }), false);
  assert.equal(googleMapsProxyAvailable({}), false);
});

test('the token is in the payload for index.html only', () => {
  assert.deepEqual(clientEnvPayload(FAKE_ENV, { page: 'index.html' }), {
    GOOGLE_MAPS_PROXY_AVAILABLE: true, CESIUM_ION_TOKEN: 'test-cesium-token-1',
  });
  for (const page of ['admin.html', 'login.html', 'landing.html', '/index.html', 'INDEX.HTML', undefined]) {
    const payload = clientEnvPayload(FAKE_ENV, { page });
    assert.deepEqual(payload, { GOOGLE_MAPS_PROXY_AVAILABLE: true }, `page ${page}`);
    assert.equal(JSON.stringify(payload).includes('test-cesium-token-1'), false);
  }
  assert.deepEqual(clientEnvPayload({}, { page: 'admin.html' }), { GOOGLE_MAPS_PROXY_AVAILABLE: false });
  assert.equal(JSON.stringify(clientEnvPayload(FAKE_ENV, { page: 'index.html' })).includes('test-google-key-1'), false);
});

test('the payload is read live from the env it is given', () => {
  const env = { GOOGLE_MAPS_API_KEY: '' };
  assert.equal(clientEnvPayload(env, { page: 'index.html' }).GOOGLE_MAPS_PROXY_AVAILABLE, false);
  env.GOOGLE_MAPS_API_KEY = 'test-google-key-3';
  assert.equal(clientEnvPayload(env, { page: 'index.html' }).GOOGLE_MAPS_PROXY_AVAILABLE, true);
});

test('serialization escapes <, U+2028 and U+2029 so the script cannot break out', () => {
  const hostile = {
    CESIUM_ION_TOKEN: '</script><script>alert(1)</script><!-- x',
    GOOGLE_MAPS_PROXY_AVAILABLE: false,
    LS: `a${String.fromCodePoint(0x2028)}b${String.fromCodePoint(0x2029)}c`,
  };
  const json = serializeClientEnv(hostile);
  assert.equal(json.includes('<'), false);
  assert.equal(json.includes(String.fromCodePoint(0x2028)), false);
  assert.equal(json.includes(String.fromCodePoint(0x2029)), false);
  assert.match(json, /\\u003c\/script>\\u003cscript>alert\(1\)\\u003c\/script>\\u003c!-- x/);
  assert.match(json, /a\\u2028b\\u2029c/);
  assert.deepEqual(JSON.parse(json), hostile, 'still decodes to the same payload');

  const html = injectClientEnv(HTML, hostile);
  assert.equal(html.match(/<script>/g).length, 1, 'exactly one script element');
  assert.equal(html.match(/<\/script>/g).length, 1);
  const script = /<script>([\s\S]*?)<\/script>/.exec(html)[1];
  const fakeGlobal = {};
  // The parameter shadows the real globalThis, so the script only touches fakeGlobal.
  new Function('globalThis', script)(fakeGlobal);
  assert.deepEqual(fakeGlobal[CLIENT_ENV_GLOBAL], hostile, 'the script evaluates to the payload');
});

test('a non-object payload is rejected', () => {
  for (const bad of [undefined, null, 'x', 1, []]) {
    assert.throws(() => serializeClientEnv(bad), TypeError);
  }
});

test('the script goes right after the opening <head> tag, not into <header>', () => {
  const payload = { GOOGLE_MAPS_PROXY_AVAILABLE: true };
  const out = injectClientEnv(HTML, payload);
  const expected = '<script>globalThis.__GEV_CLIENT_ENV__={"GOOGLE_MAPS_PROXY_AVAILABLE":true};</script>';
  assert.equal(out, HTML.replace('<head>', `<head>${expected}`));
  assert.equal(out.indexOf(expected), HTML.indexOf('<head>') + '<head>'.length);

  const withAttrs = '<html><HEAD data-x="1">\n<title>t</title></HEAD></html>';
  assert.equal(injectClientEnv(withAttrs, payload), `<html><HEAD data-x="1">${expected}\n<title>t</title></HEAD></html>`);
  const headerFirst = '<html><header>x</header><head></head></html>';
  assert.equal(injectClientEnv(headerFirst, payload), `<html><header>x</header><head>${expected}</head></html>`);
});

test('every app html page has a <head> the injection can use', () => {
  for (const page of ['index.html', 'admin.html', 'login.html', 'landing.html']) {
    const html = readFileSync(new URL(`../../${page}`, import.meta.url), 'utf8');
    const out = injectClientEnv(html, clientEnvPayload({}, { page }));
    assert.ok(out.indexOf('<script>globalThis.__GEV_CLIENT_ENV__=') < out.indexOf('<script type="module"'), page);
  }
});

test('a page without <head> throws with context', () => {
  for (const html of ['<html><body></body></html>', '<html><header></header></html>', '']) {
    assert.throws(() => injectClientEnv(html, {}), /Cannot inject the client env: no <head> tag/);
  }
});
