// View mode of the Data Layers panel (list rows or grid tiles). Pure model and
// markup strings; the shell controller mounts it. Presentation only: both modes
// show the very same rows, so toggling and row lookups never change.

/** Remembered choice. Versioned like the app's other `gev:` prefs. */
export const LAYER_VIEW_STORAGE_KEY = 'gev:layers-view:v1';

export const LAYER_VIEW_MODES = Object.freeze([
  { id: 'list', label: 'List view', icon: 'view_list' },
  { id: 'grid', label: 'Grid view', icon: 'grid_view' },
]);

export const DEFAULT_LAYER_VIEW = 'list';

/** Accessible name of the switcher group. */
export const LAYER_VIEW_GROUP_LABEL = 'Layer view';

/**
 * Coerce any stored or passed value to a known mode.
 * @param {unknown} value
 * @returns {'list'|'grid'} The value when valid, otherwise the default (list).
 */
export function normalizeLayerView(value) {
  return LAYER_VIEW_MODES.some((mode) => mode.id === value) ? value : DEFAULT_LAYER_VIEW;
}

/**
 * Read the remembered mode. Storage can be absent or throw (private mode), which
 * reads as "nothing stored".
 * @param {{getItem?: Function}|null} [storage]
 * @returns {'list'|'grid'}
 */
export function readLayerView(storage) {
  try {
    return normalizeLayerView(storage?.getItem?.(LAYER_VIEW_STORAGE_KEY));
  } catch {
    return DEFAULT_LAYER_VIEW;
  }
}

/**
 * Remember a mode, best-effort; a refused write only loses the preference.
 * @param {string} mode
 * @param {{setItem?: Function}|null} [storage]
 * @returns {boolean} true if the value was stored.
 */
export function writeLayerView(mode, storage) {
  try {
    if (typeof storage?.setItem !== 'function') return false;
    storage.setItem(LAYER_VIEW_STORAGE_KEY, normalizeLayerView(mode));
    return true;
  } catch {
    return false;
  }
}

/**
 * Segmented control: two icon buttons, `aria-pressed` marks the active one.
 * @param {string} mode Active mode.
 * @returns {string} HTML.
 */
export function layerViewSwitcherMarkup(mode) {
  const active = normalizeLayerView(mode);
  const button = (entry) => `
    <button type="button" class="ee-layer-view-btn" data-layer-view="${entry.id}"
      aria-pressed="${entry.id === active}" aria-label="${entry.label}" title="${entry.label}">
      <span class="material-symbols-outlined" aria-hidden="true">${entry.icon}</span>
    </button>`;
  return `<div class="ee-layer-view" role="group" aria-label="${LAYER_VIEW_GROUP_LABEL}">${
    LAYER_VIEW_MODES.map(button).join('')}
  </div>`;
}
