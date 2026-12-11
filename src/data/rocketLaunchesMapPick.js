// Map interaction for Space Missions: click selection, overlap picker and hover tooltip.

import * as Cesium from 'cesium';
import { MISSION_MAP_SELECT_EVENT } from '../contextModePolicy.js';
import { emptyClickClearsSelection } from './rocketLaunchesDim.js';
import { focusMission, setSelectedMission } from './rocketLaunchesFocus.js';
import { entityLaunchId } from './rocketLaunchesOverlay.js';
import { closeMissionPicker, hideMissionTooltip, openMissionPicker, showMissionTooltip } from './rocketLaunchesPicker.js';
import { S, _declutterTime } from './rocketLaunchesState.js';
import { missionAnchorVisible } from './rocketLaunchesVisibility.js';
import { missionHitIds, missionPickRows } from './rocketLaunchesSwitch.js';

const PICK_DEPTH = 12;

/** Select a mission from the map and fly to it (shared by direct click and the picker). */
export function selectMissionFromMap(launchId) {
  setSelectedMission(launchId);
  globalThis.dispatchEvent?.(new CustomEvent(MISSION_MAP_SELECT_EVENT, { detail: { launchId } }));
  focusMission(S._launches.find((launch) => launch.id === launchId));
}

function pickedMissionEntities(viewer, position) {
  return viewer.scene.drillPick(position, PICK_DEPTH).map((picked) => picked?.id);
}

/** Canvas positions of the launch markers that are shown and on the camera-facing side. */
function visibleMarkers(viewer) {
  const time = Cesium.JulianDate.now(_declutterTime);
  const cameraPosition = viewer.scene.camera.positionWC;
  const markers = [];
  for (const entity of S._dataSource.entities.values) {
    if (!entity.show || !entity.id.startsWith('rocket-launch:')) continue;
    const position = entity.position?.getValue(time);
    if (!position || !missionAnchorVisible(cameraPosition, position)) continue;
    const canvas = viewer.scene.cartesianToCanvasCoordinates(position);
    if (canvas) markers.push({ id: entityLaunchId(entity), x: canvas.x, y: canvas.y });
  }
  return markers;
}

function missionIdsAt(viewer, position) {
  const picked = pickedMissionEntities(viewer, position);
  const ids = missionHitIds(picked.map(entityLaunchId), visibleMarkers(viewer), position);
  return { picked, ids };
}

function viewportPoint(viewer, position) {
  const rect = viewer.scene.canvas.getBoundingClientRect();
  return { x: rect.left + position.x, y: rect.top + position.y };
}

/** Left click: nothing clears, one mission selects, several open the overlap picker. */
export function handleMissionClick(viewer, position) {
  if (!S._enabled || !S._dataSource?.show) return;
  const { picked, ids } = missionIdsAt(viewer, position);
  if (!ids.length) {
    if (emptyClickClearsSelection(S._selectedLaunchId, picked, entityLaunchId)) setSelectedMission(null);
    return;
  }
  if (ids.length === 1) {
    selectMissionFromMap(ids[0]);
    return;
  }
  openMissionPicker(
    document.body,
    missionPickRows(S._launches, ids),
    viewportPoint(viewer, position),
    selectMissionFromMap,
  );
}

/** Mouse move: pointer cursor and a name/date tooltip over any mission dot. */
export function handleMissionHover(viewer, position) {
  if (!S._enabled || !S._dataSource?.show) return;
  const { ids } = missionIdsAt(viewer, position);
  viewer.scene.canvas.style.cursor = ids.length ? 'pointer' : '';
  const [row] = missionPickRows(S._launches, ids.slice(0, 1));
  if (!row) {
    hideMissionTooltip();
    return;
  }
  const more = ids.length > 1 ? ` (+${ids.length - 1} more)` : '';
  showMissionTooltip(document.body, { name: row.name, date: `${row.date}${more}` }, viewportPoint(viewer, position));
}

/** Drop transient map UI (picker, tooltip); used when the layer goes off. */
export function clearMissionMapUi() {
  closeMissionPicker();
  hideMissionTooltip();
}
