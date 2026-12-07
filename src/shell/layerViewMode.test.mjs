import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  DEFAULT_LAYER_VIEW, LAYER_VIEW_MODES, LAYER_VIEW_STORAGE_KEY,
  layerViewSwitcherMarkup, normalizeLayerView, readLayerView, writeLayerView,
} from './layerViewMode.js';
import { planRows } from './layerRows.js';
import { LAYER_GROUPS } from './layerStatus.js';

const stripComments = (text) => text.replace(/\/\*[\s\S]*?\*\//g, '');
const css = stripComments(readFileSync(new URL('../theme/layerGrid.css', import.meta.url), 'utf8'));
const theme = readFileSync(new URL('../theme/theme.css', import.meta.url), 'utf8');
const controller = readFileSync(new URL('./shellController.js', import.meta.url), 'utf8');

function memoryStorage(initial) {
  const values = new Map(initial === undefined ? [] : [[LAYER_VIEW_STORAGE_KEY, initial]]);
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  };
}

test('the default view is the list', () => {
  assert.equal(DEFAULT_LAYER_VIEW, 'list');
  assert.equal(readLayerView(memoryStorage()), 'list');
  assert.equal(readLayerView(null), 'list');
});

test('the choice survives a write/read round trip under the versioned key', () => {
  const storage = memoryStorage();
  assert.equal(writeLayerView('grid', storage), true);
  assert.equal(storage.getItem('gev:layers-view:v1'), 'grid');
  assert.equal(readLayerView(storage), 'grid');
  writeLayerView('list', storage);
  assert.equal(readLayerView(storage), 'list');
});

test('invalid stored values fall back to the list', () => {
  for (const bad of ['', 'tiles', 'GRID', '{"a":1}', 'null']) {
    assert.equal(readLayerView(memoryStorage(bad)), 'list', bad);
  }
  assert.equal(normalizeLayerView(undefined), 'list');
  assert.equal(normalizeLayerView(42), 'list');
});

test('a throwing or read-only store never breaks the panel', () => {
  const throwing = {
    getItem() { throw new Error('SecurityError'); },
    setItem() { throw new Error('QuotaExceeded'); },
  };
  assert.equal(readLayerView(throwing), 'list');
  assert.equal(writeLayerView('grid', throwing), false);
  assert.equal(writeLayerView('grid', {}), false);
  assert.equal(writeLayerView('bogus', memoryStorage()), true, 'bogus values are stored as the default');
});

test('the switcher is a labelled group of two pressed-state icon buttons', () => {
  const html = layerViewSwitcherMarkup('grid');
  assert.match(html, /role="group" aria-label="Layer view"/);
  assert.equal((html.match(/<button type="button"/g) || []).length, 2);
  assert.match(html, /data-layer-view="list"[^>]*aria-pressed="false"[^>]*aria-label="List view"/);
  assert.match(html, /data-layer-view="grid"[^>]*aria-pressed="true"[^>]*aria-label="Grid view"/);
  assert.match(html, />view_list</);
  assert.match(html, />grid_view</);
  // An unknown mode renders the default as pressed.
  assert.match(layerViewSwitcherMarkup('x'), /data-layer-view="list"[^>]*aria-pressed="true"/);
  assert.deepEqual(LAYER_VIEW_MODES.map((mode) => mode.id), ['list', 'grid']);
});

test('the controller mounts the switcher, applies data-view and persists clicks', () => {
  assert.match(controller, /layerViewSwitcherMarkup\(readLayerView\(storage\)\)/);
  assert.match(controller, /container\.dataset\.view = mode/);
  assert.match(controller, /writeLayerView\(mode, storage\)/);
  assert.match(controller, /cleanups\.push\(mountLayerView\(\)\)/);
  // Toggle logic is not reached from the view code.
  assert.doesNotMatch(controller, /setEnabled|_onPanelToggleClick/);
});

test('every layer is planned with its status word and group, whatever the view', () => {
  const now = 1_700_000_000_000;
  const layers = [
    { id: 'flights', name: 'Live Flights', showInTogglePanel: true, enabled: true, stats: { count: 3, lastUpdate: now } },
    { id: 'earthquakes', name: 'Earthquakes', showInTogglePanel: true, enabled: false, stats: {} },
    { id: 'traffic', name: 'Street Traffic', showInTogglePanel: true, enabled: false, stats: {} },
  ];
  const plan = planRows(layers, now);
  assert.equal(plan.length, layers.length);
  const groupIds = LAYER_GROUPS.map((group) => group.id);
  for (const entry of plan) {
    assert.ok(entry.id && entry.label, 'each tile has an id and a name');
    assert.ok(entry.statusText.length > 0, `${entry.id} has a status word`);
    assert.ok(groupIds.includes(entry.group), `${entry.id} belongs to a group`);
  }
  assert.deepEqual(plan.map((entry) => entry.group), ['pergerakan', 'lingkungan', 'kota']);
  assert.equal(plan[0].statusText, 'Live');
  assert.equal(plan[1].statusText, 'Off');
});

test('grid CSS keeps the switch, status and name visible and headings full width', () => {
  assert.match(theme, /@import '\.\/layerGrid\.css'/);
  assert.ok(theme.indexOf('layerGrid.css') > theme.indexOf('close.css'), 'loads after close.css');
  const grid = css.match(/\.data-toggle-list\[data-view='grid'\] \{([^}]*)\}/)?.[1] || '';
  assert.match(grid, /display: grid;/);
  assert.match(grid, /repeat\(auto-fill, minmax\(var\(--layers-tile-min, 132px\), 1fr\)\)/);
  assert.match(css, /> \.ee-layer-group \{\s*grid-column: 1 \/ -1;/);
  // Nothing is removed in grid.
  assert.doesNotMatch(css, /display: none;/);
  assert.match(css, /\.data-toggle-btn \{ grid-area: switch; \}/);
  assert.match(css, /\.ee-layer-status \{[^}]*grid-area: status;/);
  // Tiles holding open row controls span the row.
  assert.match(css, /:has\(> \.data-toggle-controls:not\(\[hidden\]\)\) \{\s*grid-column: 1 \/ -1;/);
});

test('the switcher buttons have a pressed shape, hover and focus ring', () => {
  assert.match(css, /\.ee-layer-view-btn\[aria-pressed='true'\] \{[^}]*background: var\(--ee-accent\)/);
  assert.match(css, /\.ee-layer-view-btn:hover/);
  assert.match(css, /\.ee-layer-view-btn:focus-visible \{[^}]*outline: 2px solid/);
});

const shellCss = stripComments(readFileSync(new URL('../theme/shell.css', import.meta.url), 'utf8'));
const rowsSource = readFileSync(new URL('./layerRows.js', import.meta.url), 'utf8');
const panelSource = readFileSync(new URL('../data/managerTogglePanel.js', import.meta.url), 'utf8');

test('the meta line never depends on hover or focus, in either view', () => {
  for (const [name, sheet] of [['shell.css', shellCss], ['layerGrid.css', css]]) {
    const selectors = [...sheet.matchAll(/([^{}]+)\{/g)].map((m) => m[1]);
    const bad = selectors.filter((s) => s.includes('.data-toggle-meta') && /:(hover|focus)/.test(s));
    assert.deepEqual(bad, [], `${name} has no hover/focus rule for the meta line`);
  }
  assert.match(shellCss, /\.data-toggle-meta \{\s*display: block;/);
  assert.match(shellCss, /\.data-toggle-meta:empty \{ display: none; \}/);
  assert.doesNotMatch(css, /\.data-toggle-meta \{[^}]*display: none/);
});

test('the meta line is rendered from the existing meta text and tooltipped', () => {
  assert.match(panelSource, /bottomRow\.className = 'data-toggle-meta';\s*bottomRow\.textContent = this\._buildMetaText\(layer\)/);
  assert.match(rowsSource, /metaEl\.title = metaEl\.textContent/);
  // The status tooltip no longer stands in for the hidden meta line.
  assert.doesNotMatch(rowsSource, /status\.title/);
});

test('grid tile footer: count left, switch right, pinned to the tile bottom', () => {
  const tile = css.match(/> \.data-toggle-row \{([^}]*)\}/)?.[1] || '';
  assert.match(tile, /'meta meta'\s*'count switch'\s*'controls controls'/);
  assert.match(tile, /grid-template-rows: auto auto 1fr auto auto;/);
  assert.match(tile, /align-content: stretch;/);
  assert.match(css, /\.data-count \{\s*grid-area: count;/);
  assert.match(css, /\.data-toggle-btn \{ grid-area: switch; \}/);
  assert.match(css, /\.data-toggle-meta \{\s*grid-area: meta;[^}]*text-overflow: ellipsis;[^}]*white-space: nowrap;/);
});

test('tiles with open row controls still span the full width', () => {
  assert.match(css, /\.data-toggle-row:has\(> \.data-toggle-controls:not\(\[hidden\]\)\) \{\s*grid-column: 1 \/ -1;/);
  assert.match(css, /\.data-toggle-controls \{\s*grid-area: controls;/);
});
