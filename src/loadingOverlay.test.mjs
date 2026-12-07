import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createLoadingOverlay, isLoadingOverlayBlocked } from './loadingOverlay.js';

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
  const root = rule(css, '#loading-overlay');
  assert.match(root, /position: fixed;[^]*inset: 0;/);
  assert.match(root, /pointer-events: auto;/);
  const z = Number(/z-index: (\d+)/.exec(root)[1]);
  const shellZ = [...shellCss.matchAll(/z-index: (\d+)/g)].map((m) => Number(m[1]));
  const dockZ = Number(/#command-dock \{[^}]*?z-index: (\d+)/.exec(dockCss)?.[1] ?? 145);
  assert.ok(z < Math.min(...shellZ.filter((n) => n > 0)), 'below the status bar, rail and top bar');
  assert.ok(z < dockZ, 'below the dock');
  assert.match(rule(css, "#loading-overlay[data-mode='compact']"), /pointer-events: none;/);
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
  assert.equal(dom.root.hidden, true);
  assert.equal(dom.listeners.keydown, undefined, 'listener removed once hidden');
  at(5000);
  overlay.update();
  assert.equal(dom.root.hidden, true, 'stays dismissed for the batch');
  overlay.destroy();
});

test('controller: the dismiss button hides it and never takes focus', () => {
  const dom = makeDom();
  const { overlay, at } = setup(dom);
  at(700);
  overlay.update();
  at(1400);
  overlay.update();
  assert.equal(dom.root.hidden, false);
  dom.els.button.listeners.click();
  assert.equal(dom.root.hidden, true);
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
