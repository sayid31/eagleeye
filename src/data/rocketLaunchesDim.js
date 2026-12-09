// Pure selection-dimming rules for Space Missions (entity state -> visual state).

/** Marker size in px for each role (an unselected overview marker is 5 px). */
export const MISSION_MARKER_PIXELS = Object.freeze({ normal: 5, dimmed: 3, selected: 8 });

/** Opacity of a dimmed marker; the others are fully opaque. */
export const MISSION_DIMMED_ALPHA = 0.4;

/**
 * Decide how one mission entity looks given the current selection.
 * With no selection only launch markers show. With a selection the chosen
 * mission shows all its elements and is enlarged; every other mission keeps
 * only a small translucent marker (no trajectory, orbit, recovery or labels).
 * @param {string} entityId Cesium entity id, e.g. `rocket-orbit:abc`.
 * @param {string|null} selectedLaunchId Selected mission id, or null.
 * @returns {{role: 'normal'|'selected'|'dimmed'|'hidden', show: boolean, pixelSize: number, alpha: number}}
 */
export function missionEntityVisual(entityId, selectedLaunchId) {
  const match = String(entityId || '').match(/^rocket-([^:]+):([^:]+)/);
  const isMarker = match?.[1] === 'launch';
  if (!selectedLaunchId) {
    return isMarker
      ? { role: 'normal', show: true, pixelSize: MISSION_MARKER_PIXELS.normal, alpha: 1 }
      : { role: 'hidden', show: false, pixelSize: MISSION_MARKER_PIXELS.normal, alpha: 1 };
  }
  if (match?.[2] === selectedLaunchId) {
    return { role: 'selected', show: true, pixelSize: MISSION_MARKER_PIXELS.selected, alpha: 1 };
  }
  return isMarker
    ? { role: 'dimmed', show: true, pixelSize: MISSION_MARKER_PIXELS.dimmed, alpha: MISSION_DIMMED_ALPHA }
    : { role: 'hidden', show: false, pixelSize: MISSION_MARKER_PIXELS.dimmed, alpha: MISSION_DIMMED_ALPHA };
}

/**
 * A left click clears the selection only when it lands on nothing: no mission
 * entity and no other entity (photoreal tile features carry no entity id).
 * @param {string|null} selectedLaunchId Selected mission id, or null.
 * @param {Array<object|undefined>} pickedEntities Entities under the cursor.
 * @param {(entity: object) => string|null} launchIdOf Mission id of an entity.
 * @returns {boolean}
 */
export function emptyClickClearsSelection(selectedLaunchId, pickedEntities, launchIdOf) {
  if (!selectedLaunchId) return false;
  return !pickedEntities.some((entity) => entity && (launchIdOf(entity) || entity.id));
}

/**
 * Whether a keydown should clear the mission selection: Esc outside text fields.
 * @param {{key?: string, defaultPrevented?: boolean, target?: {tagName?: string, isContentEditable?: boolean}}} event
 * @param {string|null} selectedLaunchId Selected mission id, or null.
 * @returns {boolean}
 */
export function escapeClearsSelection(event, selectedLaunchId) {
  if (!selectedLaunchId || event?.key !== 'Escape' || event.defaultPrevented) return false;
  const tag = String(event.target?.tagName || '').toUpperCase();
  return !(event.target?.isContentEditable || tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT');
}
