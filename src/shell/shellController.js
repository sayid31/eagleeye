// Mounts the shell chrome (top bar, icon rail, status bar) and keeps it in sync.
// Presentation only: every action proxies to an existing control, and layer
// state is read from DataLayerManager.getAll() without writing to it.
import * as Cesium from 'cesium';
import { forward as toMGRS } from 'mgrs';
import { ellipsoidalToMslDisplayM, geoidHeight } from '../data/geoid.js';
import { activeCount, applyRowPlan, planRows } from './layerRows.js';
import { summarizeSources } from './layerStatus.js';
import {
  layerViewSwitcherMarkup, normalizeLayerView, readLayerView, writeLayerView,
} from './layerViewMode.js';
import {
  formatAltitude, formatDms, formatMgrs, formatUtcClock, healthLabels,
} from './shellFormat.js';
import { mapTone } from './mapTone.js';
import { RAIL_PANELS_CHANGED_EVENT } from './railPanelExclusive.js';
import { RAIL_ITEMS, railMarkup, statusBarMarkup, topBarMarkup } from './shellMarkup.js';
import { mountShellSearch } from './shellSearch.js';
import { lockSearchInputs, premiumSearchAllowed } from '../geocodePremium.js';
import { mountStylePicker } from './stylePickerMount.js';

const REFRESH_MS = 1500;
const CLOCK_MS = 1000;
const POSITION_MS = 500;
const PANEL_TITLE = 'Data layers';
const RAIL_PANELS = Object.freeze({ layers: 'data-panel', camera: 'cctv-panel', scenes: 'scene-panel',
  display: 'pp-toggles', context: 'global-context-panel',
});

/**
 * Mount the shell. Returns a disposer that removes the markup and timers.
 * @param {{viewer: object, dataManager: object, mapStackController?: object}} deps
 * @returns {() => void}
 */
export function initShell({ viewer, dataManager, mapStackController }) {
  if (document.getElementById('shell-topbar')) return () => {};
  document.body.classList.add('ee-shell');
  document.body.insertAdjacentHTML('afterbegin', topBarMarkup() + railMarkup() + statusBarMarkup());

  const $ = (id) => document.getElementById(id);
  const cleanups = [];

  const input = $('shell-search-input');
  cleanups.push(mountShellSearch({
    input,
    legacy: $('location-search'),
    box: input.closest('.shell-search'),
    status: $('shell-search-status'),
  }));
  // A premium lock that landed before the shell mounted still has to disable the box.
  if (!premiumSearchAllowed()) lockSearchInputs(document);
  const onGlobalKey = (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      input.focus();
    }
  };
  document.addEventListener('keydown', onGlobalKey);
  cleanups.push(() => document.removeEventListener('keydown', onGlobalKey));

  // Chrome text that sits straight on the map flips tone with the basemap.
  const applyMapTone = (stackId) => { document.body.dataset.mapTone = mapTone(stackId); };
  const onStackChange = (event) => applyMapTone(event.detail?.activeId);
  applyMapTone(mapStackController?.getActiveId?.());
  window.addEventListener('gev:map-stack-changed', onStackChange);
  cleanups.push(() => {
    window.removeEventListener('gev:map-stack-changed', onStackChange);
    delete document.body.dataset.mapTone;
  });

  const onRailClick = (event) => {
    const button = event.target.closest?.('.shell-rail-btn');
    if (!button) return;
    const item = RAIL_ITEMS.find((entry) => entry.id === button.dataset.railId);
    // Exclusivity lives in setPanelCollapsed, which the proxied click reaches.
    document.querySelector(item?.target || '')?.click();
    syncRail();
  };
  $('shell-rail').addEventListener('click', onRailClick);
  window.addEventListener(RAIL_PANELS_CHANGED_EVENT, syncRail);
  cleanups.push(() => window.removeEventListener(RAIL_PANELS_CHANGED_EVENT, syncRail));
  cleanups.push(mountStylePicker());

  function syncRail() {
    for (const [railId, panelId] of Object.entries(RAIL_PANELS)) {
      const button = document.querySelector(`.shell-rail-btn[data-rail-id="${railId}"]`);
      const open = !document.getElementById(panelId)?.classList.contains('collapsed');
      button?.classList.toggle('active', open);
      button?.setAttribute('aria-pressed', open ? 'true' : 'false');
      button?.setAttribute('aria-expanded', open ? 'true' : 'false');
    }
  }

  function refreshLayers() {
    const layers = dataManager.getAll();
    const container = $('data-toggles');
    if (container) applyRowPlan(container, planRows(layers));
    const summary = summarizeSources(layers);
    const labels = healthLabels(summary);
    $('shell-health-live').textContent = labels.live;
    $('shell-health-degraded').textContent = labels.degraded;
    $('shell-health-degraded-wrap').hidden = !labels.degraded;
    syncRail();
    syncPanelHeader(layers);
  }

  // List/grid switch for the layer panel. Only `data-view` on the container and
  // the pressed state change; the rows themselves are untouched.
  function mountLayerView() {
    const header = document.querySelector('#data-panel .panel-header');
    const container = $('data-toggles');
    if (!header || !container) return () => {};
    let storage = null;
    try {
      storage = window.localStorage;
    } catch {
      // Blocked storage: the choice just is not remembered.
    }
    const apply = (mode) => {
      container.dataset.view = mode;
      for (const button of header.querySelectorAll('[data-layer-view]')) {
        button.setAttribute('aria-pressed', String(button.dataset.layerView === mode));
      }
    };
    header.querySelector('.panel-collapse-btn')
      ?.insertAdjacentHTML('beforebegin', layerViewSwitcherMarkup(readLayerView(storage)));
    apply(readLayerView(storage));
    const onClick = (event) => {
      const mode = event.target.closest?.('[data-layer-view]')?.dataset.layerView;
      if (!mode) return;
      apply(normalizeLayerView(mode));
      writeLayerView(mode, storage);
    };
    header.addEventListener('click', onClick);
    return () => {
      header.removeEventListener('click', onClick);
      header.querySelector('.ee-layer-view')?.remove();
      delete container.dataset.view;
    };
  }

  function syncPanelHeader(layers) {
    const header = document.querySelector('#data-panel .panel-header');
    if (!header) return;
    const title = header.querySelector('.panel-title');
    if (title && title.textContent !== PANEL_TITLE) title.textContent = PANEL_TITLE;
    let chip = header.querySelector('.ee-active-count');
    if (!chip) {
      chip = document.createElement('span');
      chip.className = 'ee-active-count';
      header.querySelector('.panel-divider')?.after(chip);
    }
    const text = `${activeCount(layers)} active`;
    if (chip.textContent !== text) chip.textContent = text;
  }

  function refreshPosition() {
    const cartographic = viewer.camera.positionCartographic;
    if (!cartographic) return;
    const lat = Cesium.Math.toDegrees(cartographic.latitude);
    const lon = Cesium.Math.toDegrees(cartographic.longitude);
    let mgrs = '—';
    try {
      mgrs = formatMgrs(toMGRS([lon, lat], 4));
    } catch {
      // MGRS is undefined near the poles (outside 80°S–84°N); keep the dash.
    }
    let geoidN = null;
    try {
      geoidN = geoidHeight(lat, lon);
    } catch {
      // Geoid grid not loaded yet: ellipsoidal height is shown until it is.
    }
    const msl = ellipsoidalToMslDisplayM(cartographic.height, Number.isFinite(geoidN) ? geoidN : null);
    $('shell-coords').textContent = `${formatDms(lat, 'lat')} ${formatDms(lon, 'lon')}`;
    $('shell-mgrs').textContent = `MGRS ${mgrs}`;
    $('shell-alt').textContent = `Alt ${formatAltitude(msl)}`;
  }

  const tick = () => { $('shell-clock').textContent = formatUtcClock(new Date()); };
  tick();
  cleanups.push(mountLayerView());
  refreshLayers();
  refreshPosition();
  const timers = [
    setInterval(tick, CLOCK_MS),
    setInterval(refreshLayers, REFRESH_MS),
    setInterval(refreshPosition, POSITION_MS),
  ];
  const unsubscribe = dataManager.subscribe(refreshLayers);

  return () => {
    timers.forEach(clearInterval);
    unsubscribe();
    cleanups.forEach((fn) => fn());
    for (const id of ['shell-topbar', 'shell-rail', 'shell-statusbar']) $(id)?.remove();
    document.body.classList.remove('ee-shell');
  };
}
