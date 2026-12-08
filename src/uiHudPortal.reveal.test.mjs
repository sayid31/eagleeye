import { afterEach, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { hudPortalMixin } from './uiHudPortal.js';

const saved = {};

function el(classes) {
  const set = new Set(classes);
  return { classList: { contains: (n) => set.has(n), remove: (n) => set.delete(n) }, getBoundingClientRect: () => ({ top: 0 }), scrollTop: 0 };
}

beforeEach(() => {
  saved.raf = globalThis.requestAnimationFrame;
  globalThis.requestAnimationFrame = (fn) => { fn(); return 0; };
});
afterEach(() => { globalThis.requestAnimationFrame = saved.raf; });

test('choosing a style reveals its sliders without opening the View panel or any other panel', () => {
  const opened = [];
  const sliderPanel = el(['active', 'collapsed']);
  const host = {
    _sliderPanel: sliderPanel,
    _ppToggles: el(['collapsed']),
    _syncPanelCollapseButton() {},
    setPanelCollapsed: (...args) => opened.push(args),
  };
  hudPortalMixin._revealStyleParameters.call(host);
  assert.deepEqual(opened, []);
  assert.equal(sliderPanel.classList.contains('collapsed'), false, 'the slider section itself expands');
  assert.equal(host._ppToggles.classList.contains('collapsed'), true);
});
