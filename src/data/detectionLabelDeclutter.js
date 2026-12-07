import { placeLabelsWithoutOverlap } from './detectionLabelCollision.js';

/**
 * Per-frame label declutter for sources that opt in with
 * `candidate.avoidLabelOverlap` (set from the layer's detectable objects;
 * today only CCTV). Runs on the arbiter's render entries — i.e. on the
 * rectangles actually about to be painted — because the arbiter only checks
 * overlap at solve time: incumbents may keep an overlapping corner
 * (`labelArbiter.js` `attempt(candidate, true)`) and labels drift against each
 * other between solves as the camera moves.
 *
 * Entries of sources that did not opt in are never dropped; they act as fixed
 * obstacles so opted-in labels do not cover them. A dropped label's marker
 * and hover/click target live elsewhere and are untouched.
 *
 * Stability: opted-in entries are ordered selected first, then semantic
 * priority, then labels drawn last frame (incumbents), then the arbiter's
 * nearest-to-center order, then key. Incumbency means a label that was
 * winning keeps winning while rectangles shift by a few pixels; rectangles are
 * also snapped outward to a small pixel lattice so sub-pixel drift cannot flip
 * a verdict.
 *
 * @module detectionLabelDeclutter
 */

/** Gap between two kept labels; matches the arbiter's own 4 px padding. */
export const DECLUTTER_GAP_PX = 4;
/** Lattice rectangles are grown onto, for flicker resistance. */
export const DECLUTTER_SNAP_PX = 4;

const rectOfEntry = (entry) => entry.placement.rect;
const keyOfEntry = (entry) => entry.candidate.key;

/**
 * Create a declutter pass holding last frame's winners.
 * @returns {{apply: (entries: Array<Object>, viewport: {width:number,height:number}, reserved?: Array<Object>) => Array<Object>}}
 */
export function createLabelDeclutter() {
  let previous = new Set();
  let next = new Set();
  const optedIn = [];
  const obstacles = [];
  const result = { placed: [], skippedIds: [] };
  const extent = { width: 0, height: 0 };

  const byPriority = (a, b) => {
    if (a.selected !== b.selected) return a.selected ? -1 : 1;
    const pa = a.candidate.priority || 0;
    const pb = b.candidate.priority || 0;
    if (pa !== pb) return pb - pa;
    const ia = previous.has(a.candidate.key);
    if (ia !== previous.has(b.candidate.key)) return ia ? -1 : 1;
    const da = a.candidate.centerDistance || 0;
    const db = b.candidate.centerDistance || 0;
    if (da !== db) return da - db;
    return a.candidate.key < b.candidate.key ? -1 : (a.candidate.key > b.candidate.key ? 1 : 0);
  };

  return {
    /**
     * Remove overlapping opted-in entries from `entries` in place.
     * @param {Array<Object>} entries - Arbiter render entries (`{candidate, placement, selected}`).
     * @param {{width:number,height:number}} viewport - Canvas size, for the grid extent.
     * @returns {Array<Object>} The same array, compacted.
     */
    apply(entries, viewport) {
      optedIn.length = 0;
      obstacles.length = 0;
      for (let i = 0; i < entries.length; i++) {
        const entry = entries[i];
        if (entry.candidate.avoidLabelOverlap === true) optedIn.push(entry);
        else obstacles.push(entry.placement.rect);
      }
      next.clear();
      if (optedIn.length > 0) {
        extent.width = viewport.width;
        extent.height = viewport.height;
        optedIn.sort(byPriority);
        placeLabelsWithoutOverlap(optedIn, {
          rectFor: rectOfEntry,
          idFor: keyOfEntry,
          gapPx: DECLUTTER_GAP_PX,
          snapPx: DECLUTTER_SNAP_PX,
          // Extent only: labels are already clamped to the canvas upstream.
          viewport: extent,
          reserved: obstacles,
          out: result,
        });
        for (let i = 0; i < result.placed.length; i++) next.add(result.placed[i].candidate.key);
        let write = 0;
        for (let i = 0; i < entries.length; i++) {
          const entry = entries[i];
          if (entry.candidate.avoidLabelOverlap === true && !next.has(entry.candidate.key)) continue;
          entries[write++] = entry;
        }
        entries.length = write;
      }
      const swap = previous;
      previous = next;
      next = swap;
      return entries;
    },
  };
}
