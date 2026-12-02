// The photoreal tileset now reaches MapStackController after boot
// (DECISIONS 2026-12-02). While it loads, Google 3D stays pickable and a
// switch to it waits for the tileset; a failed load fails that switch through
// setStack's normal error path. Cesium network calls are stubbed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as Cesium from 'cesium';
import { MapStackController } from './mapStackController.js';

/** A promise plus its resolve handle. */
function deferred() {
  let resolve;
  const promise = new Promise((res) => { resolve = res; });
  return { promise, resolve };
}

/** Controller built without a tileset, as boot builds it now. */
function harness() {
  const original = {
    arcgis: Cesium.ArcGisMapServerImageryProvider.fromUrl,
    terrainUrl: Cesium.CesiumTerrainProvider.fromUrl,
    warn: console.warn,
  };
  Cesium.ArcGisMapServerImageryProvider.fromUrl = async () => new Cesium.OpenStreetMapImageryProvider({ url: 'https://tile.openstreetmap.org/' });
  Cesium.CesiumTerrainProvider.fromUrl = async () => { throw new Error('no network in tests'); };
  console.warn = () => {};
  const layers = [];
  const viewer = {
    scene: { canvas: { width: 800, height: 600 }, globe: { show: true }, frameState: {}, setTerrain() {} },
    camera: { moveEnd: new Cesium.Event() },
    imageryLayers: {
      add: (layer) => layers.push(layer),
      remove: (layer) => { const i = layers.indexOf(layer); if (i >= 0) layers.splice(i, 1); },
    },
    terrainProvider: null,
  };
  const changes = [];
  const errors = [];
  const controller = new MapStackController(viewer, {
    googleTileset: null,
    onChange: (state) => changes.push(state),
    onError: (message) => errors.push(message),
  });
  return {
    controller,
    viewer,
    changes,
    errors,
    restore() {
      Cesium.ArcGisMapServerImageryProvider.fromUrl = original.arcgis;
      Cesium.CesiumTerrainProvider.fromUrl = original.terrainUrl;
      console.warn = original.warn;
    },
  };
}

test('without a pending load the photoreal stack is unavailable, as before', () => {
  const h = harness();
  try {
    assert.equal(h.controller.isStackAvailable('photoreal'), false);
  } finally { h.restore(); }
});

test('a pending tileset keeps Google 3D pickable; the late tileset is then shown on demand', async () => {
  const h = harness();
  try {
    await h.controller.activateBootStack();
    const load = deferred();
    h.controller.setPendingGoogleTileset(load.promise);
    assert.equal(h.controller.isStackAvailable('photoreal'), true);
    assert.equal(h.controller.isGoogleTilesetPending(), true);

    const tileset = { show: false };
    const switching = h.controller.setStack('photoreal');
    await Promise.resolve();
    assert.equal(h.viewer.scene.globe.show, true, 'the base globe stays up while the tileset loads');
    assert.equal(h.controller.getState().status, 'switching');

    assert.equal(h.controller.attachGoogleTileset(tileset), true);
    load.resolve(tileset);
    const state = await switching;
    assert.equal(state.activeId, 'photoreal');
    assert.equal(tileset.show, true);
    assert.equal(h.viewer.scene.globe.show, false);
    assert.equal(h.controller.isGoogleTilesetPending(), false);
  } finally { h.restore(); }
});

test('a late tileset that nobody asked for stays hidden and the boot stack stays on', async () => {
  const h = harness();
  try {
    await h.controller.activateBootStack();
    const load = deferred();
    h.controller.setPendingGoogleTileset(load.promise);
    const tileset = { show: false };
    h.controller.attachGoogleTileset(tileset);
    load.resolve(tileset);
    await load.promise;
    assert.equal(h.controller.getActiveId(), 'esri-imagery');
    assert.equal(tileset.show, false);
    assert.equal(h.controller.isStackAvailable('photoreal'), true);
  } finally { h.restore(); }
});

test('a failed load fails a waiting switch through the normal error path and keeps the globe', async () => {
  const h = harness();
  try {
    await h.controller.activateBootStack();
    const load = deferred();
    h.controller.setPendingGoogleTileset(load.promise);
    const switching = h.controller.setStack('photoreal');
    const changesBefore = h.changes.length;
    h.controller.markGoogleTilesetUnavailable();
    assert.equal(h.changes.length, changesBefore + 1, 'the picker is told photoreal became unavailable');
    load.resolve(null);
    const state = await switching;
    assert.equal(state.activeId, 'esri-imagery');
    assert.match(state.lastError, /unavailable/);
    assert.ok(h.errors.some((message) => /unavailable/.test(message)), 'reported through onError (Server Log)');
    assert.equal(h.viewer.scene.globe.show, true);
    assert.equal(h.controller.isStackAvailable('photoreal'), false);
  } finally { h.restore(); }
});

test('a newer switch made while the tileset loads wins over the waiting photoreal switch', async () => {
  const h = harness();
  try {
    await h.controller.activateBootStack();
    const load = deferred();
    h.controller.setPendingGoogleTileset(load.promise);
    const tileset = { show: false };
    const photoreal = h.controller.setStack('photoreal');
    const osm = h.controller.setStack('osm');
    h.controller.attachGoogleTileset(tileset);
    load.resolve(tileset);
    await Promise.all([photoreal, osm]);
    assert.equal(h.controller.getActiveId(), 'osm');
    assert.equal(tileset.show, false, 'the superseded switch never showed the tileset');
  } finally { h.restore(); }
});

test('the premium lock refuses a late tileset and hides the pending stack', () => {
  const h = harness();
  try {
    h.controller.setPendingGoogleTileset(deferred().promise);
    h.controller.premiumLockReason = 'Premium required (test)';
    assert.equal(h.controller.isStackAvailable('photoreal'), false);
    assert.equal(h.controller.attachGoogleTileset({ show: false }), false);
    assert.equal(h.controller.googleTileset, null);
  } finally { h.restore(); }
});

test('marking unavailable without a pending load emits nothing (keyless boot)', () => {
  const h = harness();
  try {
    h.controller.markGoogleTilesetUnavailable();
    assert.equal(h.changes.length, 0);
  } finally { h.restore(); }
});
