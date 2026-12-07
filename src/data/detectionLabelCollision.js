/**
 * Pure, collision-aware greedy label placement.
 *
 * Candidates arrive already ordered by priority. Each one is kept when its
 * rectangle (plus a gap) clears every rectangle kept so far, otherwise it is
 * skipped — never moved. Overlap uses the same strict test as the label
 * arbiter (`labelArbiter.js#overlaps`): rectangles whose distance is exactly
 * `gapPx` do not collide.
 *
 * A uniform grid over typed arrays keeps a query to the handful of rectangles
 * sharing a cell, so a pass is near O(n); the grid is reused between calls so
 * a per-frame pass allocates nothing beyond the arrays the caller passes as
 * `out`. No module state besides that scratch grid; no Cesium/DOM access.
 *
 * @module detectionLabelCollision
 */

const CELL_PX = 64;
const MAX_CELLS_PER_AXIS = 128;
const DEFAULT_EXTENT_PX = 4096;
const NO_ENTRY = -1;

/** Uniform grid over placed rectangles; cell indices clamp to the grid edge. */
class RectGrid {
  constructor() {
    this.cols = 0;
    this.rows = 0;
    this.heads = new Int32Array(0);
    this.nextEntry = new Int32Array(256);
    this.entryRect = new Int32Array(256);
    this.entryCount = 0;
    this.rects = new Float64Array(1024);
    this.rectCount = 0;
  }

  reset(width, height) {
    this.cols = Math.min(MAX_CELLS_PER_AXIS, Math.max(1, Math.ceil(width / CELL_PX)));
    this.rows = Math.min(MAX_CELLS_PER_AXIS, Math.max(1, Math.ceil(height / CELL_PX)));
    const cells = this.cols * this.rows;
    if (this.heads.length < cells) this.heads = new Int32Array(cells);
    this.heads.fill(NO_ENTRY, 0, cells);
    this.entryCount = 0;
    this.rectCount = 0;
  }

  _col(x) {
    return Math.min(this.cols - 1, Math.max(0, Math.floor(x / CELL_PX)));
  }

  _row(y) {
    return Math.min(this.rows - 1, Math.max(0, Math.floor(y / CELL_PX)));
  }

  /** True when the rectangle, grown by `gap`, strictly overlaps a stored one. */
  collides(x, y, w, h, gap) {
    const { rects, heads, nextEntry, entryRect } = this;
    const c1 = this._col(x + w + gap);
    const r1 = this._row(y + h + gap);
    for (let r = this._row(y - gap); r <= r1; r++) {
      for (let c = this._col(x - gap); c <= c1; c++) {
        for (let e = heads[r * this.cols + c]; e !== NO_ENTRY; e = nextEntry[e]) {
          const i = entryRect[e] * 4;
          if (x < rects[i] + rects[i + 2] + gap
            && x + w + gap > rects[i]
            && y < rects[i + 1] + rects[i + 3] + gap
            && y + h + gap > rects[i + 1]) return true;
        }
      }
    }
    return false;
  }

  add(x, y, w, h) {
    if ((this.rectCount + 1) * 4 > this.rects.length) {
      const grown = new Float64Array(this.rects.length * 2);
      grown.set(this.rects);
      this.rects = grown;
    }
    const rectIndex = this.rectCount++;
    const base = rectIndex * 4;
    this.rects[base] = x;
    this.rects[base + 1] = y;
    this.rects[base + 2] = w;
    this.rects[base + 3] = h;
    const c1 = this._col(x + w);
    const r1 = this._row(y + h);
    for (let r = this._row(y); r <= r1; r++) {
      for (let c = this._col(x); c <= c1; c++) {
        if (this.entryCount >= this.entryRect.length) {
          const size = this.entryRect.length * 2;
          const nextGrown = new Int32Array(size);
          const rectGrown = new Int32Array(size);
          nextGrown.set(this.nextEntry);
          rectGrown.set(this.entryRect);
          this.nextEntry = nextGrown;
          this.entryRect = rectGrown;
        }
        const cell = r * this.cols + c;
        const e = this.entryCount++;
        this.entryRect[e] = rectIndex;
        this.nextEntry[e] = this.heads[cell];
        this.heads[cell] = e;
      }
    }
  }
}

const _grid = new RectGrid();
const _snap = { x: 0, y: 0, w: 0, h: 0 };

function isUsableRect(rect) {
  return rect !== null && typeof rect === 'object'
    && Number.isFinite(rect.x) && Number.isFinite(rect.y)
    && Number.isFinite(rect.w) && Number.isFinite(rect.h)
    && rect.w > 0 && rect.h > 0;
}

/** Grow `rect` outward onto a `snapPx` lattice into `_snap` (no-op when 0). */
function snapOutward(rect, snapPx) {
  if (!(snapPx > 0)) {
    _snap.x = rect.x; _snap.y = rect.y; _snap.w = rect.w; _snap.h = rect.h;
    return _snap;
  }
  const x0 = Math.floor(rect.x / snapPx) * snapPx;
  const y0 = Math.floor(rect.y / snapPx) * snapPx;
  _snap.x = x0;
  _snap.y = y0;
  _snap.w = Math.ceil((rect.x + rect.w) / snapPx) * snapPx - x0;
  _snap.h = Math.ceil((rect.y + rect.h) / snapPx) * snapPx - y0;
  return _snap;
}

/**
 * Keep the highest-priority candidates whose rectangles do not overlap.
 * @template T
 * @param {T[]} candidates - Already ordered, highest priority first.
 * @param {Object} options
 * @param {(candidate: T) => {x:number,y:number,w:number,h:number}} options.rectFor - Screen rectangle of a candidate.
 * @param {(candidate: T) => (string|number)} [options.idFor] - Id reported for a skipped candidate (default `candidate.key ?? candidate.id`).
 * @param {number} [options.gapPx=4] - Minimum clear distance between kept rectangles.
 * @param {number} [options.snapPx=0] - Grow every rectangle outward onto this pixel lattice, so sub-pixel camera drift cannot flip a verdict.
 * @param {{width:number,height:number}} [options.viewport] - Rectangles not fully inside are skipped.
 * @param {Array<{x:number,y:number,w:number,h:number}>} [options.reserved] - Fixed obstacles (HUD, labels of other layers) that candidates must clear.
 * @param {{placed: T[], skippedIds: Array<string|number>}} [options.out] - Reused result object.
 * @returns {{placed: T[], skippedIds: Array<string|number>}} Kept candidates (input order) and skipped ids.
 */
export function placeLabelsWithoutOverlap(candidates, options) {
  const {
    rectFor,
    idFor = (candidate) => candidate.key ?? candidate.id,
    gapPx = 4,
    snapPx = 0,
    viewport = null,
    reserved = null,
    out = null,
  } = options;
  const result = out || { placed: [], skippedIds: [] };
  result.placed.length = 0;
  result.skippedIds.length = 0;
  if (!candidates || candidates.length === 0) return result;

  _grid.reset(viewport ? viewport.width : DEFAULT_EXTENT_PX, viewport ? viewport.height : DEFAULT_EXTENT_PX);
  if (reserved) {
    for (let i = 0; i < reserved.length; i++) {
      if (!isUsableRect(reserved[i])) continue;
      const r = snapOutward(reserved[i], snapPx);
      _grid.add(r.x, r.y, r.w, r.h);
    }
  }
  for (let i = 0; i < candidates.length; i++) {
    const candidate = candidates[i];
    const rect = rectFor(candidate);
    let keep = isUsableRect(rect);
    if (keep && viewport) {
      keep = rect.x >= 0 && rect.y >= 0
        && rect.x + rect.w <= viewport.width && rect.y + rect.h <= viewport.height;
    }
    if (keep) {
      const r = snapOutward(rect, snapPx);
      keep = !_grid.collides(r.x, r.y, r.w, r.h, gapPx);
      if (keep) _grid.add(r.x, r.y, r.w, r.h);
    }
    if (keep) result.placed.push(candidate);
    else result.skippedIds.push(idFor(candidate));
  }
  return result;
}
