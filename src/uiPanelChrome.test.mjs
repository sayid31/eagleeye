// src/uiPanelChrome.test.mjs
import { afterEach, beforeEach, mock, test } from 'node:test';
import assert from 'node:assert/strict';
import { panelChromeMixin } from './uiPanelChrome.js';

const CLOSE_DELAY_MS = 420;

/** Minimal stand-in for a dock tray: classes, listeners and containment. */
function fakeTray(id) {
  const classes = new Set(['collapsed']);
  const listeners = new Map();
  const closeButton = {
    listeners: [],
    addEventListener(type, listener) { if (type === 'click') this.listeners.push(listener); },
    click() {
      const event = { stopped: false, stopPropagation() { this.stopped = true; } };
      this.listeners.forEach((listener) => listener(event));
      return event;
    },
  };
  const tray = {
    closeButton,
    id,
    classList: {
      contains: (name) => classes.has(name),
      add: (name) => classes.add(name),
      remove: (name) => classes.delete(name),
    },
    addEventListener(type, listener) {
      listeners.set(type, [...(listeners.get(type) || []), listener]);
    },
    querySelector: (selector) => (selector === '.dock-close-btn' ? closeButton : null),
    contains: (element) => element === tray,
    matches: () => false,
    fire(type, event = {}) {
      for (const listener of listeners.get(type) || []) listener(event);
    },
  };
  return tray;
}

/** A StyleManager stand-in whose setPanelCollapsed records and applies each call. */
function initAutoHover(tray, { autoClose } = {}) {
  const host = {
    calls: [],
    setPanelCollapsed(panelId, collapsed, options = {}) {
      this.calls.push({ panelId, collapsed, options });
      if (collapsed) tray.classList.add('collapsed');
      else tray.classList.remove('collapsed');
    },
  };
  panelChromeMixin._initAutoHoverPanel.call(host, tray.id, {
    openDelayMs: 140,
    closeDelayMs: CLOSE_DELAY_MS,
    hoverOpen: false,
    ...(autoClose === undefined ? {} : { autoClose }),
  });
  return host;
}

let tray;

beforeEach(() => {
  mock.timers.enable({ apis: ['setTimeout'] });
  tray = fakeTray('control-panel');
  globalThis.window = { setTimeout: (...args) => globalThis.setTimeout(...args) };
  globalThis.document = { getElementById: (id) => (id === tray.id ? tray : null), activeElement: null };
});

afterEach(() => {
  mock.timers.reset();
  delete globalThis.window;
  delete globalThis.document;
});

test('the blur from collapsing the tray does not close it again after a reopen', () => {
  const host = initAutoHover(tray);
  host.setPanelCollapsed(tray.id, false, { explicit: true });
  // Unpinned with the pointer away: the tray collapses while a tile holds focus,
  // and the browser blurs that now-hidden tile a frame later.
  host.setPanelCollapsed(tray.id, true, { explicit: true });
  tray.fire('focusout', { relatedTarget: null });
  // Reopened by voice, a share link or code before the close delay ran out.
  host.setPanelCollapsed(tray.id, false, { explicit: true });
  mock.timers.tick(CLOSE_DELAY_MS * 2);

  assert.equal(tray.classList.contains('collapsed'), false, 'the reopened tray stays open');
  assert.equal(host.calls.length, 3, 'no auto-close call after the reopen');
});

test('focus leaving an open tray still closes it after the close delay', () => {
  const host = initAutoHover(tray);
  host.setPanelCollapsed(tray.id, false, { explicit: true });
  tray.fire('focusout', { relatedTarget: null });
  mock.timers.tick(CLOSE_DELAY_MS - 1);
  assert.equal(tray.classList.contains('collapsed'), false, 'still open inside the delay');

  mock.timers.tick(1);
  assert.equal(tray.classList.contains('collapsed'), true);
  assert.deepEqual(host.calls.at(-1), { panelId: tray.id, collapsed: true, options: {} });
});

test('focus moving between controls inside the tray schedules no close', () => {
  const host = initAutoHover(tray);
  host.setPanelCollapsed(tray.id, false, { explicit: true });
  tray.fire('focusout', { relatedTarget: tray });
  mock.timers.tick(CLOSE_DELAY_MS * 2);

  assert.equal(tray.classList.contains('collapsed'), false);
  assert.equal(host.calls.length, 1);
});

test('every .pp-icon row aligns at the shared rule and uses the Material Symbols icon system', async () => {
  const { readFileSync } = await import('node:fs');
  const css = readFileSync(new URL('../style.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const rule = css.match(/\n\.pp-icon \{([^}]*)\}/)[1];
  assert.match(rule, /display:\s*inline-flex/);
  assert.match(rule, /align-items:\s*center/);
  assert.match(rule, /height:\s*14px/);
  const icons = [...html.matchAll(/<span class="pp-icon([^"]*)"[^>]*>/g)];
  assert.ok(icons.length >= 8);
  for (const [, extra] of icons) assert.match(extra, /material-symbols-outlined/);
});

test('with autoClose off the tray survives pointer-leave and focus-out indefinitely', () => {
  const host = initAutoHover(tray, { autoClose: false });
  host.setPanelCollapsed(tray.id, false, { explicit: true });
  tray.fire('pointerleave', { pointerType: 'mouse' });
  tray.fire('focusout', { relatedTarget: null });
  mock.timers.tick(CLOSE_DELAY_MS * 10);

  assert.equal(tray.classList.contains('collapsed'), false);
  assert.equal(host.calls.length, 1, 'no close call was made');
});

test('the X button closes the tray explicitly without the click reopening it', () => {
  const host = initAutoHover(tray, { autoClose: false });
  host.setPanelCollapsed(tray.id, false, { explicit: true });
  const event = tray.closeButton.click();

  assert.equal(event.stopped, true, 'the click must not reach the tray-level reopen handler');
  assert.equal(tray.classList.contains('collapsed'), true);
  assert.deepEqual(host.calls.at(-1), { panelId: tray.id, collapsed: true, options: { explicit: true } });
});

test('Escape inside an open tray closes it', () => {
  const host = initAutoHover(tray, { autoClose: false });
  host.setPanelCollapsed(tray.id, false, { explicit: true });
  tray.fire('keydown', { key: 'Escape', preventDefault() {} });
  assert.equal(tray.classList.contains('collapsed'), true);
});

test('the Visual panel markup carries an X close button and no pin button', async () => {
  const { readFileSync } = await import('node:fs');
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(html, /<button class="dock-close-btn" data-close-target="control-panel" type="button" aria-label="Close"[^>]*>\s*<span class="material-symbols-outlined" aria-hidden="true">close<\/span>/);
  assert.doesNotMatch(html, /data-pin-target="control-panel"/);
});
