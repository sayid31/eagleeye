/**
 * Background load of the Google Photorealistic 3D tileset at boot.
 *
 * The splash used to wait for this load (1.0–1.8 s measured, on every keyed
 * boot) although the tileset is created hidden and the boot basemap is a
 * globe imagery stack. Boot now starts the load, carries on with the base
 * globe, and applies the tileset whenever it arrives — exactly as the
 * awaited path did: added to the scene hidden, handed to the map-stack
 * controller, offered to the annotation draping. DECISIONS 2026-12-02.
 *
 * Kept free of Cesium and DOM imports so `node:test` can drive it with doubles.
 *
 * @module photorealBackgroundLoad
 */
import { selectMapStartupRoute } from './mapStartup.js';

/**
 * Apply one settled photoreal load result to the scene and the controller.
 * @param {{tileset: object|null, route: string, errors: Error[]}} result
 * @param {{scene: object, mapStackController: object, onTileset?: Function,
 *   logger?: {info: Function, warn: Function}}} deps
 * @returns {object|null} The tileset now in the scene, or null.
 */
export function applyPhotorealResult(result, {
  scene, mapStackController, onTileset = () => {}, logger = console,
}) {
  const tileset = result?.tileset || null;
  const errors = Array.isArray(result?.errors) ? result.errors : [];
  if (tileset) {
    // Hidden: the boot basemap is a globe imagery stack, and a hidden
    // tileset does not stream, so Google 3D costs nothing until it is picked.
    tileset.show = false;
    if (!mapStackController.attachGoogleTileset(tileset)) {
      // The account's premium lock arrived first; Google 3D stays off.
      tileset.destroy?.();
      return null;
    }
    // NOTE: Cesium World Terrain stays off — it conflicts with Google 3D at
    // high zoom; the photoreal tiles carry their own terrain/elevation.
    scene.primitives.add(tileset);
    onTileset(tileset);
    logger.info(`[Init] Google 3D Tiles loaded via ${result.route}.`);
    return tileset;
  }
  if (errors.length) {
    logger.warn('[Init] Google 3D Tiles unavailable, using the keyless globe:', errors.at(-1));
  }
  mapStackController.markGoogleTilesetUnavailable();
  // Without a tileset only a globe stack can be on screen; make sure its
  // globe is visible (boot hides it until a stack is applied).
  if (mapStackController.getActiveStack?.()?.kind !== 'photoreal') scene.globe.show = true;
  return null;
}

/**
 * Start the photoreal load without waiting for it. The returned promise never
 * rejects: a thrown load is treated as an unavailable tileset.
 * @param {{load: Function, credentials: {googleProxyAvailable?: boolean, cesiumToken?: string},
 *   scene: object, mapStackController: object, onTileset?: Function,
 *   logger?: {info: Function, warn: Function}}} options
 *   `load(credentials)` resolves to `{tileset, route, errors}` (loadPhotorealisticTileset).
 * @returns {Promise<object|null>} Settles once the result has been applied.
 */
export function startPhotorealBackgroundLoad({ load, credentials = {}, ...deps }) {
  const settled = Promise.resolve()
    .then(() => load(credentials))
    .catch((error) => ({
      tileset: null,
      route: 'osm',
      errors: [error instanceof Error ? error : new Error(String(error))],
    }))
    .then((result) => applyPhotorealResult(result, deps))
    .catch((error) => {
      (deps.logger || console).warn('[Init] Could not apply the Google 3D tileset:', error);
      deps.mapStackController.markGoogleTilesetUnavailable();
      return null;
    });
  // Only a keyed boot has a tileset on the way; a keyless one never offers
  // the photoreal stack, not even for the instant its load takes to settle.
  if (selectMapStartupRoute(credentials) !== 'osm') {
    deps.mapStackController.setPendingGoogleTileset(settled);
  }
  return settled;
}
