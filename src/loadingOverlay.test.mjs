import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createLoadingOverlay, isLoadingOverlayBlocked } from './loadingOverlay.js';
import { PANEL_Z_MAX } from './panelPositionConstants.js';
import { aggregateLayerLoading } from './loadingFeedback.js';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const css = readFileSync(new URL('./theme/loadingOverlay.css', import.meta.url), 'utf8');
const themeCss = readFileSync(new URL('./theme/theme.css', import.meta.url), 'utf8');
const shellCss = readFileSync(new URL('./theme/shell.css', import.meta.url), 'utf8');
const dockCss = readFileSync(new URL('../style.css', import.meta.url), 'utf8');

const rule = (source, selector) => {
  const start = source.indexOf(`${selector} {`);
  assert.notEqual(start, -1, `${selector} rule exists`);
  return source.slice(start, source.indexOf('}', start));
};

test('markup: a polite status live region, a real dismiss button, no alertdialog', () => {
  assert.match(html, /<p id="loading-overlay-announce"[^>]*role="status"[^>]*aria-live="polite"/);
  assert.match(html, /<div id="loading-overlay"[^>]* hidden>/);
  assert.match(html, /<button type="button" class="loading-overlay-dismiss"[^>]*>Continue in background<\/button>/);
  assert.match(html, /<button type="button" class="loading-overlay-close"[^>]*aria-label="Close loading panel"/);
  assert.doesNotMatch(html, /alertdialog/);
  assert.doesNotMatch(html, /id="loading-overlay"[^>]*tabindex/);
});

test('css: the scrim blocks pointer events and sits under every shell control', () => {
  const scrim = rule(css, '#loading-overlay::before');
  assert.match(scrim, /position: fixed;[^]*inset: 0;/);
  assert.match(scrim, /pointer-events: auto;/);
  const z = Number(/z-index: (\d+)/.exec(scrim)[1]);
  const shellZ = [...shellCss.matchAll(/z-index: (\d+)/g)].map((m) => Number(m[1]));
  const dockZ = Number(/#command-dock \{[^}]*?z-index: (\d+)/.exec(dockCss)?.[1] ?? 145);
  assert.ok(z < Math.min(...shellZ.filter((n) => n > 0)), 'below the status bar, rail and top bar');
  assert.ok(z < dockZ, 'below the dock');
  assert.match(rule(css, "#loading-overlay[data-mode='compact']::before"), /display: none;/);
  assert.match(rule(css, '#loading-overlay'), /display: contents;/, 'no stacking context, so the card can outrank the scrim');
});

/** Every z-index declared in the app stylesheets, except the overlay's own and the splash. */
function otherZIndexes() {
  const sheets = [dockCss, ...readdirSync(new URL('./theme/', import.meta.url))
    .filter((name) => name.endsWith('.css') && name !== 'loadingOverlay.css')
    .map((name) => readFileSync(new URL(`./theme/${name}`, import.meta.url), 'utf8'))];
  const values = [];
  for (const sheet of sheets) {
    for (const [, selector, body] of sheet.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      if (selector.includes('#loading-screen')) continue; // the splash hides the overlay instead
      for (const [, n] of body.matchAll(/z-index:\s*(\d+)/g)) values.push(Number(n));
    }
  }
  return values;
}

test('css: the loading card is in front of every panel, dock, rail, bar, toast and popup', () => {
  const card = Number(/z-index: (\d+)/.exec(rule(css, '.loading-overlay-card'))[1]);
  const others = otherZIndexes();
  assert.ok(others.length > 20, 'the scan found the stylesheet z-index values');
  assert.ok(card > Math.max(...others), `card ${card} above ${Math.max(...others)}`);
  assert.ok(card > PANEL_Z_MAX, 'above the draggable panel band');
  assert.match(rule(css, '.loading-overlay-card'), /position: fixed;/);
  // The compact card is the same element, so it keeps the same level.
  assert.doesNotMatch(rule(css, "#loading-overlay[data-mode='compact'] .loading-overlay-card"), /z-index/);
});

test('css: reduced motion stops the spinner and the button has a focus ring', () => {
  assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{\s*\.loading-overlay-spinner \{ animation: none; \}/);
  assert.match(css, /\.loading-overlay-dismiss:focus-visible[^{]*\{[^}]*outline: 2px solid/);
  assert.doesNotMatch(css, /#[0-9a-fA-F]{3,6}\b/, 'token colours only, no hex');
  assert.match(themeCss, /@import '\.\/loadingOverlay\.css';/);
});

/** Minimal DOM double: just what the controller touches. */
function makeDom({ splash = false, modal = false } = {}) {
  const listeners = {};
  const make = () => ({
    hidden: true, dataset: {}, textContent: '', children: [], listeners: {},
    addEventListener(type, fn) { this.listeners[type] = fn; },
    removeEventListener(type) { delete this.listeners[type]; },
    replaceChildren(...kids) { this.children = kids; },
    querySelector() { return null; },
  });
  const root = make();
  const els = { title: make(), rows: make(), button: make(), close: make() };
  root.querySelector = (sel) => ({
    '[data-loading-overlay-rows]': els.rows,
    '[data-loading-overlay-title]': els.title,
    '[data-loading-overlay-dismiss]': els.button,
    '[data-loading-overlay-close]': els.close,
  })[sel];
  const doc = {
    flags: { splash, modal },
    getElementById: (id) => (id === 'loading-screen' && doc.flags.splash
      ? { classList: { contains: () => false } } : null),
    querySelector: () => (doc.flags.modal ? {} : null),
    createElement: () => ({ ...make(), append() {}, setAttribute() {}, className: '' }),
    addEventListener: (type, fn) => { listeners[type] = fn; },
    removeEventListener: (type) => { delete listeners[type]; },
  };
  return { doc, root, els, listeners, announce: make() };
}

function setup(dom) {
  let clock = 0;
  let rows = [{ id: 'traffic', name: 'Traffic', enabled: true, stats: { loading: true } }];
  const overlay = createLoadingOverlay({
    root: dom.root,
    announce: dom.announce,
    doc: dom.doc,
    now: () => clock,
    sample: () => ({ records: rows.map((r) => ({
      id: r.id, label: r.name, loading: true, refresh: false, lifecycleState: 'enabling',
    })) }),
  });
  return { overlay, at: (ms) => { clock = ms; }, setRows: (next) => { rows = next; } };
}

/** Controller fed by real `aggregateLayerLoading` over a mutable `getAll()`-shaped list. */
function setupLayers(dom, t) {
  let clock = 0;
  let layers = [];
  const overlay = createLoadingOverlay({
    root: dom.root,
    announce: dom.announce,
    doc: dom.doc,
    now: () => clock,
    sample: () => aggregateLayerLoading(layers),
  });
  t.after(() => overlay.destroy());
  return {
    overlay,
    at: (ms) => { clock = ms; overlay.update(); },
    set: (lifecycleState, stats) => {
      layers = [{ id: 'traffic', name: 'Traffic', enabled: lifecycleState !== 'disabled' && lifecycleState !== 'enabling', lifecycleState, stats }];
    },
  };
}

test('controller: switching a layer off and on again shows the overlay every time it waits', (t) => {
  const dom = makeDom();
  const { at, set } = setupLayers(dom, t);
  const stale = { count: 120, lastUpdate: 5 };
  set('enabling', { loading: true, count: 0 });
  at(0);
  set('enabled', { loading: true, count: 0 });
  at(700);
  assert.equal(dom.root.hidden, false, 'first load shows');
  set('enabled', { loading: false, ...stale });
  at(1300);
  assert.equal(dom.root.hidden, true, 'hidden once loaded');
  set('disabled', { loading: false, ...stale });
  at(2000);
  set('enabling', { loading: true, ...stale });
  at(3000);
  set('enabled', { loading: true, ...stale });
  at(3100);
  assert.equal(dom.root.hidden, true, 'not before the 600 ms delay');
  at(3700);
  assert.equal(dom.root.hidden, false, 'second load shows too');
  assert.equal(dom.root.dataset.mode, 'blocking');
});

test('controller: a periodic refresh of a layer already showing data never shows it', (t) => {
  const dom = makeDom();
  const { at, set } = setupLayers(dom, t);
  set('enabled', { loading: true, count: 120, lastUpdate: 5 });
  at(0);
  at(5000);
  assert.equal(dom.root.hidden, true);
});

test('controller: an instant cache hit never flashes the overlay', (t) => {
  const dom = makeDom();
  const { at, set } = setupLayers(dom, t);
  set('enabling', { loading: true, count: 120, lastUpdate: 5 });
  at(0);
  set('enabled', { loading: false, count: 120, lastUpdate: 5 });
  at(200);
  at(2000);
  assert.equal(dom.root.hidden, true);
});

test('controller: Continue in background leaves the compact card until loads finish; its close button hides it', (t) => {
  const dom = makeDom();
  const { at, set } = setupLayers(dom, t);
  set('enabling', { loading: true, count: 0 });
  at(0);
  at(700);
  dom.els.button.listeners.click();
  assert.equal(dom.root.hidden, false, 'still visible after dismissal');
  assert.equal(dom.root.dataset.mode, 'compact', 'compact corner card, scrim gone');
  assert.equal(dom.els.title.textContent, 'Still loading: Traffic');
  dom.listeners.keydown?.({ key: 'Escape', defaultPrevented: false });
  assert.equal(dom.root.hidden, false, 'Esc does not close the compact card');
  set('enabled', { loading: false, count: 5, lastUpdate: 9 });
  at(5000);
  assert.equal(dom.root.hidden, true, 'gone once every load finished');

  set('enabling', { loading: true, count: 0 });
  at(6000);
  at(6700);
  assert.equal(dom.root.dataset.mode, 'blocking', 'a new batch blocks again');
  dom.els.button.listeners.click();
  dom.els.close.listeners.click();
  assert.equal(dom.root.hidden, true, 'closed for this batch');
  at(9000);
  assert.equal(dom.root.hidden, true);
});

test('controller: paints after 600 ms, announces once, Esc dismisses only when unhandled', () => {
  const dom = makeDom();
  const { overlay, at } = setup(dom);
  overlay.update();
  assert.equal(dom.root.hidden, true);
  at(650);
  overlay.update();
  assert.equal(dom.root.hidden, false);
  assert.equal(dom.root.dataset.mode, 'blocking');
  assert.equal(dom.announce.textContent, 'Loading data: Traffic');
  assert.ok(dom.listeners.keydown, 'Esc listener only while visible');
  dom.listeners.keydown({ key: 'Escape', defaultPrevented: true });
  assert.equal(dom.root.hidden, false, 'a handled Escape is ignored');
  dom.listeners.keydown({ key: 'Escape', defaultPrevented: false });
  assert.equal(dom.root.hidden, false);
  assert.equal(dom.root.dataset.mode, 'compact', 'Esc drops the scrim and keeps the compact card');
  at(5000);
  overlay.update();
  assert.equal(dom.root.dataset.mode, 'compact', 'stays compact for the batch');
  overlay.destroy();
});

test('controller: the dismiss button drops the scrim and never takes focus', () => {
  const dom = makeDom();
  const { overlay, at } = setup(dom);
  at(700);
  overlay.update();
  at(1400);
  overlay.update();
  assert.equal(dom.root.hidden, false);
  dom.els.button.listeners.click();
  assert.equal(dom.root.dataset.mode, 'compact');
  overlay.destroy();
});

test('controller: blocked by the splash or a modal dialog', () => {
  const dom = makeDom({ splash: true });
  const { overlay, at } = setup(dom);
  at(2000);
  overlay.update();
  assert.equal(dom.root.hidden, true);
  assert.equal(isLoadingOverlayBlocked(dom.doc), true);
  dom.doc.flags.splash = false;
  dom.doc.flags.modal = true;
  assert.equal(isLoadingOverlayBlocked(dom.doc), true);
  dom.doc.flags.modal = false;
  at(2700);
  overlay.update();
  assert.equal(dom.root.hidden, false, 'shown once the splash lifts and 600 ms have passed');
  overlay.destroy();
});
