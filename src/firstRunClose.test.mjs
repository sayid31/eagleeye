import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { FIRST_RUN_SESSION_KEY, initFirstRunExperience } from './firstRunExperience.js';

const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const css = fs.readFileSync(new URL('../style.css', import.meta.url), 'utf8');

test('the launcher markup has a real, labelled close button', () => {
  assert.match(
    html,
    /<button type="button" class="first-run-close" data-first-run-close aria-label="Close">/,
  );
  // The ESC hint stays next to the button, not instead of it.
  assert.match(html, /<span>ESC to close<\/span>/);
});

test('the close button is a 40px target with hover and focus-visible styles', () => {
  const block = css.match(/\.first-run-close \{([^}]*)\}/)?.[1] || '';
  assert.match(block, /width: 40px;/);
  assert.match(block, /height: 40px;/);
  assert.match(css, /\.first-run-close:hover \{/);
  assert.match(css, /\.first-run-close:focus-visible \{/);
  assert.match(css, /#first-run-launcher h2 \{ padding-right: 2\.6rem; \}/);
});

/** Minimal DOM double: just what initFirstRunExperience touches. */
function launcherDouble() {
  const listeners = new Map();
  const classes = new Set();
  const closeButton = {
    listeners: new Map(),
    addEventListener(type, fn) { this.listeners.set(type, fn); },
  };
  const root = {
    dataset: {},
    hidden: true,
    isConnected: true,
    removed: false,
    classList: {
      add: (name) => classes.add(name),
      remove: (name) => classes.delete(name),
      contains: (name) => classes.has(name),
    },
    setAttribute() {},
    addEventListener() {},
    remove() { root.removed = true; },
    contains: () => true,
    getClientRects: () => [{}],
    getBoundingClientRect: () => ({ width: 0, height: 0 }),
    querySelectorAll: () => [],
    querySelector: (selector) => (selector === '[data-first-run-close]' ? closeButton : null),
  };
  const previouslyFocused = { isConnected: true, focused: 0, focus() { this.focused += 1; } };
  const documentRef = {
    activeElement: previouslyFocused,
    body: { classList: { contains: () => false }, focus() {} },
    getElementById: (id) => (id === 'first-run-launcher' ? root : null),
    addEventListener: (type, fn) => listeners.set(type, fn),
    removeEventListener: (type) => listeners.delete(type),
  };
  const store = () => {
    const values = new Map();
    return {
      getItem: (key) => values.get(key) ?? null,
      setItem: (key, value) => values.set(key, value),
      removeItem: (key) => values.delete(key),
    };
  };
  const session = store();
  const launch = () => {
    const handle = initFirstRunExperience({
      styleManager: {},
      dataManager: {},
      documentRef,
      storage: store(),
      sessionStorageRef: session,
      location: { search: '' },
    });
    classes.add('visible'); // requestAnimationFrame is absent under node
    return handle;
  };
  return { root, closeButton, documentRef, listeners, previouslyFocused, session, classes, launch };
}

test('clicking the close button runs the same dismissal as ESC', () => {
  const ui = launcherDouble();
  assert.ok(ui.launch());
  assert.equal(typeof ui.closeButton.listeners.get('click'), 'function');

  ui.closeButton.listeners.get('click')();

  assert.equal(ui.session.getItem(FIRST_RUN_SESSION_KEY), 'dismissed');
  assert.equal(ui.classes.has('visible'), false);
  assert.equal(ui.listeners.has('keydown'), false, 'key handler is released');
  assert.equal(ui.previouslyFocused.focused, 1, 'focus returns to where it was');
});

test('ESC still dismisses, with the identical outcome', () => {
  const ui = launcherDouble();
  assert.ok(ui.launch());
  let prevented = false;

  ui.listeners.get('keydown')({
    key: 'Escape',
    defaultPrevented: false,
    preventDefault() { prevented = true; },
    stopPropagation() {},
  });

  assert.equal(prevented, true);
  assert.equal(ui.session.getItem(FIRST_RUN_SESSION_KEY), 'dismissed');
  assert.equal(ui.classes.has('visible'), false);
  assert.equal(ui.previouslyFocused.focused, 1);
});
