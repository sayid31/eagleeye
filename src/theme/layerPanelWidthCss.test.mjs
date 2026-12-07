import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const strip = (text) => text.replace(/\/\*[\s\S]*?\*\//g, '');
const read = (name) => strip(readFileSync(new URL(name, import.meta.url), 'utf8'));
const grid = read('./layerGrid.css');
const legacy = read('../../style.css');

const OLD_WIDTH_PX = 280; // the pre-change #data-panel width in style.css
const NEW_WIDTH_PX = OLD_WIDTH_PX * 2;

test('the panel width is one custom property: twice the old width, capped by the viewport', () => {
  const decl = grid.match(/--layers-panel-width:\s*([^;]+);/)?.[1] || '';
  assert.equal(decl.trim(), `min(${NEW_WIDTH_PX}px, calc(100vw - var(--left-stack-x) - 16px))`);
  assert.match(legacy, new RegExp(`#data-panel \\{\\s*--panel-expanded-width: ${OLD_WIDTH_PX}px;`));
});

test('the width applies to the Data Layers panel only, above the 720px full-width breakpoint', () => {
  const block = grid.match(/@media \(min-width: 721px\) \{([\s\S]*?)\n\}/)?.[1] || '';
  assert.match(block, /body\.ee-shell #data-panel:not\(\.collapsed\) \{ width: var\(--layers-panel-width\); \}/);
  assert.doesNotMatch(block, /cctv-panel|scene-panel|global-context-panel|pp-toggles/);
  const uses = grid.match(/var\(--layers-panel-width\)/g) || [];
  assert.equal(uses.length, 1, 'one place applies the width');
});

test('other panels keep their widths in style.css', () => {
  assert.match(legacy, /#scene-panel \{\s*--panel-expanded-width: 360px;/);
  assert.match(legacy, /#global-context-panel \{\s*--panel-expanded-width: 330px;/);
  assert.match(legacy, /#left-panel-stack \{[^}]*width: 360px;/);
});

test('grid tiles have a minimum width that gives 3 columns in the wide panel and 2 on a phone', () => {
  const rule = grid.match(/\.data-toggle-list\[data-view='grid'\] \{([^}]*)\}/)?.[1] || '';
  const min = Number(rule.match(/minmax\(var\(--layers-tile-min, (\d+)px\), 1fr\)/)?.[1]);
  assert.ok(min >= 120 && min <= 140, `tile minimum ${min}px`);
  const columns = (inner) => Math.floor((inner + 6) / (min + 6));
  assert.equal(columns(NEW_WIDTH_PX - 30), 3);
  assert.equal(columns(390 - 32 - 30), 2);
  assert.match(grid, /-webkit-line-clamp: 2;/);
});

test('the header lets the title and the pill shrink and keeps the close button', () => {
  const title = grid.match(/#data-panel \.panel-title \{([^}]*)\}/)?.[1] || '';
  assert.match(title, /min-width: 0;/);
  assert.match(title, /text-overflow: ellipsis;/);
  const pill = grid.match(/#data-panel \.panel-header \.ee-active-count \{([^}]*)\}/)?.[1] || '';
  assert.match(pill, /min-width: 0;/);
  assert.match(pill, /flex: 0 1 auto;/);
  const header = grid.match(/#data-panel \.panel-header \{([^}]*)\}/)?.[1] || '';
  assert.match(header, /min-width: 0;/);
  assert.match(grid, /\.ee-layer-view \{[^}]*flex: none;/);
  const close = readFileSync(new URL('./close.css', import.meta.url), 'utf8');
  assert.match(close, /\.panel-collapse-btn\[data-collapse-target\] \{\s*flex: none;/);
});
