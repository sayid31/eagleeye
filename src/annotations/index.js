import { createAnnotationEngine } from './annotationEngine.js';
import { createHybridAnnotationRenderer } from './hybridAnnotationRenderer.js';

/**
 * Initialize the map-annotation engine and expose it for the voice agent and
 * for manual/dev use via `window.__gevAnnotations`.
 *
 * This module is the single swap point between annotation rendering strategies.
 * This branch (Direction C) uses the HYBRID renderer: world-space draping for
 * footprints + screen-space SVG for callouts/rings/arrows. The engine, resolver,
 * and voice tool wiring are identical to the other two branches.
 */
export function initAnnotations({ viewer, tileset = null }) {
  // The photoreal tileset usually arrives after this runs (it loads behind
  // the visible app); main.js calls enableAnnotationDraping again then.
  enableAnnotationDraping(tileset);
  const renderer = createHybridAnnotationRenderer(viewer);
  const engine = createAnnotationEngine({ viewer, renderer });
  window.__gevAnnotations = engine;
  return engine;
}

/**
 * Let clamped annotation marks drape onto the photoreal tiles (world-space
 * footprint draping needs collision on the tileset). No-op without a tileset.
 * @param {object|null} tileset - The Google Photorealistic 3D tileset.
 * @returns {void}
 */
export function enableAnnotationDraping(tileset) {
  if (tileset) tileset.enableCollision = true;
}
