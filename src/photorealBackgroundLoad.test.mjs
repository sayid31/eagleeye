// Boot no longer awaits the Google Photorealistic 3D tileset before the splash
// lifts (DECISIONS 2026-12-02). These tests pin that the load starts without
// blocking, that the splash gate settles while it is still pending, and that a
// late result is applied exactly as the old awaited path applied it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyPhotorealResult, startPhotorealBackgroundLoad } from './photorealBackgroundLoad.js';
import { composeSplashReadiness } from './splashGate.js';

/** A promise plus its resolve/reject handles. */
function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

/** Scene + controller + logger doubles that record what was done to them. */
function doubles({ locked = false, activeKind = 'globe' } = {}) {
  const calls = { added: [], attached: [], pending: [], unavailable: 0, onTileset: [], info: [], warn: [] };
  const scene = { globe: { show: false }, primitives: { add: (primitive) => calls.added.push(primitive) } };
  const mapStackController = {
    setPendingGoogleTileset: (promise) => calls.pending.push(promise),
    attachGoogleTileset: (tileset) => { calls.attached.push(tileset); return !locked; },
    markGoogleTilesetUnavailable: () => { calls.unavailable += 1; },
    getActiveStack: () => ({ kind: activeKind }),
  };
  const logger = { info: (...args) => calls.info.push(args), warn: (...args) => calls.warn.push(args) };
  const onTileset = (tileset) => calls.onTileset.push(tileset);
  return { calls, deps: { scene, mapStackController, logger, onTileset }, scene };
}

const KEYED = Object.freeze({ googleProxyAvailable: false, cesiumToken: 'ion-test-token' }); // test-only

test('the load starts without blocking: the call returns while the tileset is still loading', async () => {
  const { calls, deps } = doubles();
  const pendingLoad = deferred();
  let loadCalls = 0;
  const ready = startPhotorealBackgroundLoad({
    ...deps, credentials: KEYED, load: () => { loadCalls += 1; return pendingLoad.promise; },
  });
  assert.equal(calls.pending.length, 1, 'the controller learns a tileset is on the way');
  assert.equal(calls.pending[0], ready, 'and can await the same settle promise');
  await Promise.resolve();
  assert.equal(loadCalls, 1);
  assert.equal(calls.added.length, 0, 'nothing applied before the load resolves');
  pendingLoad.resolve({ tileset: null, route: 'osm', errors: [] });
  await ready;
});

test('the splash gate settles while photoreal is still pending', async () => {
  const { deps } = doubles();
  const pendingLoad = deferred();
  const photoreal = startPhotorealBackgroundLoad({ ...deps, credentials: KEYED, load: () => pendingLoad.promise });
  let photorealSettled = false;
  void photoreal.then(() => { photorealSettled = true; });
  await composeSplashReadiness({
    viewReadyPromise: Promise.resolve(),
    firstFramePromise: Promise.resolve(),
    minVisibleMs: 0,
    setTimeoutFn: (fn) => { fn(); return 0; },
  });
  assert.equal(photorealSettled, false, 'the splash lifted with the tileset still loading');
  pendingLoad.resolve({ tileset: { show: true }, route: 'google-ion', errors: [] });
  await photoreal;
  assert.equal(photorealSettled, true);
});

test('a late tileset is applied as boot used to: hidden, in the scene, owned by the controller', async () => {
  const { calls, deps, scene } = doubles();
  const tileset = { show: true };
  const pendingLoad = deferred();
  const ready = startPhotorealBackgroundLoad({ ...deps, credentials: KEYED, load: () => pendingLoad.promise });
  pendingLoad.resolve({ tileset, route: 'google-ion', errors: [] });
  assert.equal(await ready, tileset);
  assert.equal(tileset.show, false, 'created hidden: a hidden tileset does not stream');
  assert.deepEqual(calls.added, [tileset]);
  assert.deepEqual(calls.attached, [tileset]);
  assert.deepEqual(calls.onTileset, [tileset], 'annotation draping is offered the late tileset');
  assert.equal(calls.unavailable, 0);
  assert.equal(scene.globe.show, false, 'the globe is the map stack\'s to show, not this module\'s');
  assert.match(calls.info[0][0], /Google 3D Tiles loaded via google-ion/);
});

test('a failed load warns as before, marks photoreal unavailable and shows the globe', async () => {
  const { calls, deps, scene } = doubles();
  const failure = new Error('ion 401 (test)');
  const result = await startPhotorealBackgroundLoad({
    ...deps, credentials: KEYED, load: async () => ({ tileset: null, route: 'osm', errors: [failure] }),
  });
  assert.equal(result, null);
  assert.equal(calls.unavailable, 1);
  assert.equal(calls.added.length, 0);
  assert.equal(scene.globe.show, true);
  assert.match(calls.warn[0][0], /Google 3D Tiles unavailable, using the keyless globe/);
  assert.equal(calls.warn[0][1], failure, 'the last error travels with the warning');
});

test('a thrown load is handled as an unavailable tileset, never as a rejected boot', async () => {
  const { calls, deps } = doubles();
  const result = await startPhotorealBackgroundLoad({
    ...deps, credentials: KEYED, load: () => { throw new Error('boom (test)'); },
  });
  assert.equal(result, null);
  assert.equal(calls.unavailable, 1);
  assert.match(String(calls.warn[0][1]?.message), /boom/);
});

test('a keyless boot never marks photoreal as pending', async () => {
  const { calls, deps } = doubles();
  await startPhotorealBackgroundLoad({
    ...deps, credentials: { googleProxyAvailable: false, cesiumToken: '' },
    load: async () => ({ tileset: null, route: 'osm', errors: [] }),
  });
  assert.equal(calls.pending.length, 0);
  assert.equal(calls.warn.length, 0, 'no credentials is not a failure worth a warning');
});

test('a tileset arriving after the premium lock is discarded, not added', () => {
  const { calls, deps } = doubles({ locked: true });
  let destroyed = false;
  const tileset = { show: true, destroy: () => { destroyed = true; } };
  const applied = applyPhotorealResult({ tileset, route: 'google-ion', errors: [] }, deps);
  assert.equal(applied, null);
  assert.equal(calls.added.length, 0);
  assert.equal(destroyed, true);
  assert.equal(tileset.show, false);
});

test('a failure leaves the globe alone while photoreal is the active stack', () => {
  const { deps, scene } = doubles({ activeKind: 'photoreal' });
  applyPhotorealResult({ tileset: null, route: 'osm', errors: [] }, deps);
  assert.equal(scene.globe.show, false);
});
