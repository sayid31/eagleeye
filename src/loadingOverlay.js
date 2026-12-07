/**
 * @file DOM controller for the blocking "Loading data" overlay (#loading-overlay).
 *
 * Reads the layer summary (passed in as `sample`),
 * runs it through the pure model in loadingOverlayModel.js and paints the
 * result. Work happens on layer status events (`update`) plus ONE timeout that
 * is armed only while something is pending or visible; nothing runs per frame.
 *
 * @module loadingOverlay
 */
import {
  closeLoadingOverlay,
  createLoadingOverlayState,
  dismissLoadingOverlay,
  nextOverlayWakeMs,
  presentLoadingOverlay,
  reduceLoadingOverlay,
  selectFirstLoads,
  trackSwitchedOn,
} from './loadingOverlayModel.js';

/** Selector for modal surfaces that must not be covered by the overlay. */
const MODAL_SELECTOR = 'dialog[open], [aria-modal="true"]:not([hidden]), #first-run-launcher.visible';

/**
 * Whether the splash or a modal dialog currently owns the screen.
 * @param {Document} doc - Document to inspect.
 * @returns {boolean} True when the overlay must stay hidden.
 */
export function isLoadingOverlayBlocked(doc) {
  const splash = doc.getElementById('loading-screen');
  if (splash && !splash.classList.contains('hidden')) return true;
  return Boolean(doc.querySelector(MODAL_SELECTOR));
}

/**
 * Build the overlay controller.
 * @param {object} options - Wiring.
 * @param {HTMLElement} options.root - The #loading-overlay element.
 * @param {HTMLElement} options.announce - Polite live region for the announcement.
 * @param {() => object} options.sample - Returns the current `aggregateLayerLoading` summary.
 * @param {Document} [options.doc] - Document (injectable for tests).
 * @param {() => number} [options.now] - Clock in ms.
 * @returns {{update: () => void, dismiss: () => void, close: () => void, destroy: () => void}} Controller.
 */
export function createLoadingOverlay({
  root, announce, sample, doc = document, now = () => performance.now(),
}) {
  const list = root.querySelector('[data-loading-overlay-rows]');
  const title = root.querySelector('[data-loading-overlay-title]');
  const button = root.querySelector('[data-loading-overlay-dismiss]');
  const closeButton = root.querySelector('[data-loading-overlay-close]');
  let state = createLoadingOverlayState();
  let switchedOn = {};
  let timer = null;
  let paintedKey = '';
  let announced = '';
  let keyListening = false;

  const onKeydown = (event) => {
    if (event.key === 'Escape' && !event.defaultPrevented && root.dataset.mode === 'blocking') dismiss();
  };
  const setKeyListener = (on) => {
    if (on === keyListening) return;
    keyListening = on;
    if (on) doc.addEventListener('keydown', onKeydown);
    else doc.removeEventListener('keydown', onKeydown);
  };

  function paint(view) {
    if (!view) {
      root.hidden = true;
      delete root.dataset.mode;
      paintedKey = '';
      setKeyListener(false);
      return;
    }
    const key = JSON.stringify(view);
    root.hidden = false;
    root.dataset.mode = view.mode;
    setKeyListener(true);
    if (key === paintedKey) return;
    paintedKey = key;
    title.textContent = view.title;
    list.replaceChildren(...view.rows.map((row) => {
      const item = doc.createElement('li');
      const line = doc.createElement('span');
      line.className = 'loading-overlay-row';
      const spinner = doc.createElement('span');
      spinner.className = 'loading-overlay-spinner loading-overlay-spinner-sm';
      spinner.setAttribute('aria-hidden', 'true');
      const text = doc.createElement('span');
      text.textContent = `${row.label} · ${row.seconds} s`;
      line.append(spinner, text);
      item.append(line);
      if (row.note) {
        const note = doc.createElement('span');
        note.className = 'loading-overlay-note';
        note.textContent = row.note;
        item.append(note);
      }
      return item;
    }));
    // Announce only when the set of layers changes, never on each elapsed tick.
    if (view.announcement !== announced) {
      announced = view.announcement;
      announce.textContent = view.announcement;
    }
  }

  function arm() {
    clearTimeout(timer);
    timer = null;
    const wait = nextOverlayWakeMs(state, now());
    if (wait !== null) timer = setTimeout(update, wait);
  }

  function update() {
    const at = now();
    const summary = sample();
    switchedOn = trackSwitchedOn(switchedOn, summary);
    state = reduceLoadingOverlay(state, selectFirstLoads(summary, switchedOn), at, {
      blocked: isLoadingOverlayBlocked(doc),
    });
    const view = presentLoadingOverlay(state, at);
    paint(view);
    if (!view && announced) {
      announced = '';
      announce.textContent = '';
    }
    arm();
  }

  /** Drop the scrim but keep the compact card while loads continue. */
  function dismiss() {
    state = dismissLoadingOverlay(state);
    paint(presentLoadingOverlay(state, now()));
    arm();
  }

  /** Hide the compact card for this batch. */
  function close() {
    state = closeLoadingOverlay(state);
    paint(null);
    arm();
  }

  button?.addEventListener('click', dismiss);
  closeButton?.addEventListener('click', close);

  return {
    update,
    dismiss,
    close,
    destroy() {
      clearTimeout(timer);
      timer = null;
      setKeyListener(false);
      button?.removeEventListener('click', dismiss);
      closeButton?.removeEventListener('click', close);
      root.hidden = true;
    },
  };
}
