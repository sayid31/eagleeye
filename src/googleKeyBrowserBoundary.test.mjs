// src/googleKeyBrowserBoundary.test.mjs — GOOGLE_MAPS_API_KEY never reaches the
// browser bundle: vite.config.js defines (via src/config/clientEnv.mjs) only a boolean, and no browser
// source reads a Google key or calls a keyed Google endpoint directly.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FAKE_KEY = 'AIzaFAKE-boundary-key-0123456789'; // test-only

/** Every non-test JS source under src/, excluding Node-only server code. */
function browserSources() {
  const out = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      const rel = path.relative(ROOT, full).split(path.sep).join('/');
      if (entry.isDirectory()) {
        // src/admin owns the server-side key store; src/server is Node-only.
        if (rel === 'src/admin' || rel === 'src/server') continue;
        walk(full);
      } else if (/\.(m?js|jsx)$/.test(entry.name) && !/\.test\.m?js$/.test(entry.name)) {
        out.push({ rel, text: fs.readFileSync(full, 'utf8') });
      }
    }
  };
  walk(path.join(ROOT, 'src'));
  return out;
}

const FAKE_ION_TOKEN = 'ion-FAKE-boundary-token-0123456789'; // test-only
const CLIENT_DEFINE_KEYS = [
  'import.meta.env.CESIUM_ION_TOKEN',
  'import.meta.env.GEV_APP_VERSION',
  'import.meta.env.GOOGLE_MAPS_PROXY_AVAILABLE',
];

test('vite.config.js takes its define from clientEnvDefines, which never reads the Google key into a define', () => {
  const config = fs.readFileSync(path.join(ROOT, 'vite.config.js'), 'utf8');
  assert.match(config, /^\s*define: clientEnvDefines\(env, \{/m, 'the define comes from clientEnvDefines only');
  assert.equal(/'import\.meta\.env\./.test(config), false, 'vite.config.js names no define key of its own');

  const source = fs.readFileSync(path.join(ROOT, 'src/config/clientEnv.mjs'), 'utf8');
  const body = source.slice(source.indexOf('export function clientEnvDefines'), source.indexOf('export function clientEnvPayload'));
  assert.ok(body.includes('const defines'), 'clientEnvDefines body found');
  assert.equal(/import\.meta\.env\.GOOGLE_MAPS_API_KEY'/.test(body), false);
  assert.equal(/env\.GOOGLE_MAPS_API_KEY/.test(body), false, 'only googleMapsProxyAvailable() reads the key');
});

test('clientEnvDefines exposes only the ion token and a Google boolean, in both modes', async () => {
  const { clientEnvDefines } = await import('./config/clientEnv.mjs');
  const env = { GOOGLE_MAPS_API_KEY: FAKE_KEY, CESIUM_ION_TOKEN: FAKE_ION_TOKEN, OPENAI_API_KEY: 'sk-FAKE-boundary' }; // test-only
  const inline = clientEnvDefines(env, { runtime: false, appVersion: '9.9.9' });
  assert.deepEqual(Object.keys(inline).sort(), CLIENT_DEFINE_KEYS);
  assert.equal(inline['import.meta.env.GOOGLE_MAPS_PROXY_AVAILABLE'], 'true');
  assert.equal(inline['import.meta.env.CESIUM_ION_TOKEN'], JSON.stringify(FAKE_ION_TOKEN));
  const inlineText = JSON.stringify(inline);
  assert.equal(inlineText.includes(FAKE_KEY), false, 'the Google key value must not be defined');
  assert.equal(inlineText.includes('sk-FAKE-boundary'), false, 'no other server key is defined');

  const runtime = clientEnvDefines(env, { runtime: true, appVersion: '9.9.9' });
  assert.deepEqual(Object.keys(runtime).sort(), CLIENT_DEFINE_KEYS);
  const runtimeText = JSON.stringify(runtime);
  assert.equal(runtimeText.includes(FAKE_KEY), false);
  assert.equal(runtimeText.includes(FAKE_ION_TOKEN), false, 'the runtime build bakes in no key value at all');
});

test('the evaluated vite config defines a Google boolean, never the Google key', async () => {
  // Evaluate the real config with a fake key in the environment.
  const previous = process.env.GOOGLE_MAPS_API_KEY;
  process.env.GOOGLE_MAPS_API_KEY = FAKE_KEY;
  try {
    const { default: configFactory } = await import('../vite.config.js');
    const config = configFactory({ mode: 'production', command: 'build' });
    assert.deepEqual(Object.keys(config.define).sort(), CLIENT_DEFINE_KEYS);
    assert.equal(JSON.stringify(config.define).includes(FAKE_KEY), false, 'the key value must not be defined');
    assert.equal(Object.hasOwn(config.define, 'import.meta.env.GOOGLE_MAPS_API_KEY'), false);
    assert.equal(config.define['import.meta.env.GOOGLE_MAPS_PROXY_AVAILABLE'], 'true');
    const pluginNames = config.plugins.flat().map((plugin) => plugin?.name);
    assert.ok(pluginNames.includes('google-tiles-proxy'));
    assert.ok(pluginNames.includes('google-geocode-proxy'));
  } finally {
    if (previous === undefined) delete process.env.GOOGLE_MAPS_API_KEY;
    else process.env.GOOGLE_MAPS_API_KEY = previous;
  }
});

test('no browser source reads a Google key or calls a keyed Google endpoint directly', () => {
  const sources = browserSources();
  assert.ok(sources.length > 50, 'scanned the browser sources');
  const offenders = sources
    .filter(({ rel, text }) => (
      text.includes('__GOOGLE_MAPS_API_KEY__')
      || text.includes('import.meta.env.GOOGLE_MAPS_API_KEY')
      || text.includes('GoogleMaps.defaultApiKey =')
      // Node-only modules (*.mjs under src/data) legitimately call Google with
      // the server key; browser modules (*.js) must use the /api/google/* routes.
      || (rel.endsWith('.js') && /maps\.googleapis\.com\/maps\/api\/geocode/.test(text))
    ))
    .map(({ rel }) => rel);
  assert.deepEqual(offenders, []);
});

test('the three Google geocode callers go through the same-origin proxy helpers', () => {
  const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
  assert.match(read('src/geocodeProvider.js'), /googleForwardGeocodeUrl\(/);
  assert.match(read('src/annotations/annotationResolverGeocode.js'), /googleForwardGeocodeUrl\(/);
  assert.match(read('src/voice/gevGeocodeContext.js'), /googleReverseGeocodeUrl\(/);
});
