// DOM for Space Missions map switching: the overlap picker popover and the hover tooltip.

const POPOVER_OFFSET_PX = 10;
const state = { popover: null, tooltip: null, onKey: null, onDown: null, returnFocus: null };

/** Whether the overlap picker is open. */
export function isMissionPickerOpen() {
  return Boolean(state.popover);
}

/** Close the overlap picker and give focus back to where it came from. */
export function closeMissionPicker() {
  if (!state.popover) return;
  state.popover.remove();
  state.popover = null;
  globalThis.removeEventListener?.('keydown', state.onKey, true);
  globalThis.removeEventListener?.('pointerdown', state.onDown, true);
  state.onKey = null;
  state.onDown = null;
  const target = state.returnFocus;
  state.returnFocus = null;
  if (target?.isConnected) target.focus?.();
}

function keepInside(popover, x, y) {
  const maxX = Math.max(0, globalThis.innerWidth - popover.offsetWidth - 4);
  const maxY = Math.max(0, globalThis.innerHeight - popover.offsetHeight - 4);
  popover.style.left = `${Math.min(Math.max(0, x + POPOVER_OFFSET_PX), maxX)}px`;
  popover.style.top = `${Math.min(Math.max(0, y + POPOVER_OFFSET_PX), maxY)}px`;
}

/**
 * Open the overlap picker next to the cursor.
 * @param {HTMLElement} host Element the fixed-position popover is appended to (document.body).
 * @param {Array<{id: string, name: string, date: string}>} rows Missions under the click.
 * @param {{x: number, y: number}} point Cursor position in viewport px.
 * @param {(id: string) => void} onSelect Called with the chosen mission id (the picker closes first).
 */
export function openMissionPicker(host, rows, point, onSelect) {
  closeMissionPicker();
  hideMissionTooltip();
  const popover = document.createElement('div');
  popover.className = 'space-mission-picker';
  popover.setAttribute('role', 'dialog');
  popover.setAttribute('aria-label', `${rows.length} missions here`);
  const header = document.createElement('div');
  header.className = 'space-mission-picker-header';
  const title = document.createElement('span');
  title.textContent = `${rows.length} missions here`;
  const close = document.createElement('button');
  close.type = 'button';
  close.className = 'space-mission-picker-close';
  close.setAttribute('aria-label', 'Close');
  close.textContent = '✕';
  close.addEventListener('click', closeMissionPicker);
  header.append(title, close);
  const list = document.createElement('div');
  list.className = 'space-mission-picker-list';
  for (const row of rows) {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.launchId = row.id;
    const name = document.createElement('strong');
    name.textContent = row.name;
    const date = document.createElement('small');
    date.textContent = ` · ${row.date}`;
    button.append(name, date);
    list.append(button);
  }
  list.addEventListener('click', (event) => {
    const button = event.target instanceof Element ? event.target.closest('[data-launch-id]') : null;
    if (!button) return;
    const id = button.dataset.launchId;
    closeMissionPicker();
    onSelect(id);
  });
  popover.addEventListener('keydown', (event) => {
    const items = [...list.querySelectorAll('button')];
    const at = items.indexOf(document.activeElement);
    if (event.key === 'ArrowDown') items[(at + 1) % items.length]?.focus();
    else if (event.key === 'ArrowUp') items[(at - 1 + items.length) % items.length]?.focus();
    else return;
    event.preventDefault();
  });
  popover.append(header, list);
  host.append(popover);
  keepInside(popover, point.x, point.y);
  state.popover = popover;
  state.returnFocus = document.activeElement;
  state.onKey = (event) => {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    event.stopImmediatePropagation(); // Esc closes the picker only, not the mission selection behind it.
    closeMissionPicker();
  };
  state.onDown = (event) => {
    if (!popover.contains(event.target)) closeMissionPicker();
  };
  globalThis.addEventListener?.('keydown', state.onKey, true);
  globalThis.addEventListener?.('pointerdown', state.onDown, true);
  list.querySelector('button')?.focus();
}

/** Remove the hover tooltip. */
export function hideMissionTooltip() {
  state.tooltip?.remove();
  state.tooltip = null;
}

/**
 * Show or move the hover tooltip with the mission name and date.
 * @param {HTMLElement} host Element the fixed-position tooltip is appended to (document.body).
 * @param {{name: string, date: string}} row Mission under the cursor.
 * @param {{x: number, y: number}} point Cursor position in viewport px.
 */
export function showMissionTooltip(host, row, point) {
  if (!state.tooltip) {
    state.tooltip = document.createElement('div');
    state.tooltip.className = 'space-mission-tooltip';
    state.tooltip.setAttribute('role', 'tooltip');
    host.append(state.tooltip);
  }
  state.tooltip.textContent = `${row.name} · ${row.date}`;
  state.tooltip.style.left = `${point.x + POPOVER_OFFSET_PX}px`;
  state.tooltip.style.top = `${point.y + POPOVER_OFFSET_PX}px`;
}
