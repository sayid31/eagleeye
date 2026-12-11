// src/log/actionPolicyTable.js
/**
 * Per-action allowlist of the Action Log: for every `<feature>.<action>` code
 * the arg and result keys that may be recorded, each with a type. Anything not
 * listed here is dropped by `sanitizeAction` (see actionPolicy.js).
 *
 * Type specs: `{t:'enum', v:[…]}`, `{t:'num'}`, `{t:'bool'}`, `{t:'id'}`
 * (string ≤40), `{t:'text'}` (string ≤80, redacted, digit runs masked).
 * Voice tools are keyed `voice.<tool_name>`; only safe args are listed, never
 * free text that is not named in plan/action-log-design.md.
 *
 * Pure data — no imports, safe in browser and Node.
 *
 * @module log/actionPolicyTable
 */

const en = (...v) => ({ t: 'enum', v });
const NUM = { t: 'num' };
const BOOL = { t: 'bool' };
const ID = { t: 'id' };
const TEXT = { t: 'text' };

const LOCATIONS = ['austin', 'sf', 'nyc', 'tokyo', 'london', 'paris', 'dubai', 'dc', 'jakarta', 'surabaya', 'bandung', 'medan', 'semarang', 'yogyakarta', 'makassar', 'denpasar'];
const SPEED = ['slow', 'normal', 'fast'];
// Which path decided a destination and why: voice/gevLocationIntent.js (branch and
// coordinate-query reasons) and geocodePlacesRecovery.js (Places recovery reasons).
const RESOLVED_BY = ['preset', 'coordinates', 'poi', 'geocode', 'places-recovery'];
const PLACES_RECOVERY_REASONS = ['places-recovery-accepted', 'places-recovery-rejected-name', 'places-recovery-rejected-type', 'places-recovery-rejected-distance', 'places-recovery-no-hit'];
const RESOLVE_REASONS = [
  'query-matches-preset', 'coordinates-near-preset', 'preset-only', 'query-names-preset', 'preset-mismatch', 'coordinates', 'place-query',
  'coordinates-confirmed-by-geocode', 'geocode-disagreed', 'geocode-failed', 'geocode-upstream-error', 'premium-required',
  ...PLACES_RECOVERY_REASONS, 'centred-on-capital',
];
const SEARCH_SOURCE = { resolvedBy: en('geocode', 'places-recovery'), resolveReason: en(...PLACES_RECOVERY_REASONS, 'geocode-upstream-error', 'premium-required', 'centred-on-capital') };
const OK_ONLY = { args: {}, result: {} };

/** Camera-moving tools report where they ended up through `result.label`/`pose`. */
const place = (args, result = {}) => ({ args, result: { label: TEXT, ...result } });

const VOICE = {
  fly_to_location: place(
    { locationId: en(...LOCATIONS), query: TEXT, latitude: NUM, longitude: NUM, viewMode: en('close', 'overview'), rangeM: NUM, userRequestedRange: BOOL, waitForArrival: BOOL },
    { resolvedBy: en(...RESOLVED_BY), resolveReason: en(...RESOLVE_REASONS), rangeIgnored: BOOL },
  ),
  select_nearest_aircraft: place({ layerId: en('flights', 'military'), locationId: en(...LOCATIONS), locationQuery: TEXT, latitude: NUM, longitude: NUM }, { callsign: ID }),
  adjust_camera_zoom: { args: { direction: en('in', 'out'), amount: en('little', 'medium', 'lot') }, result: {} },
  zoom_to_globe: OK_ONLY,
  set_layer_visibility: { args: { layerId: ID, enabled: BOOL }, result: {} },
  show_data_layers_menu: { args: { layerId: ID }, result: {} },
  set_panel_open: { args: { panelId: ID, open: BOOL }, result: {} },
  set_context_mode: { args: { mode: en('off', 'contacts', 'flights', 'space-missions', 'missions') }, result: {} },
  control_cockpit: { args: { action: en('enter', 'exit', 'previous', 'next', 'prev', 'status'), targetLayer: ID, aircraftClass: ID }, result: {} },
  set_visual_style: { args: { style: en('normal', 'retro', 'surveillance', 'thermal', 'anime', 'noir', 'snow') }, result: {} },
  get_entity_context: { args: { scope: en('auto', 'selected', 'in_view'), layerId: ID, limit: NUM }, result: { count: NUM } },
  get_current_view_state: OK_ONLY,
  set_hud: { args: { visible: en('on', 'off', 'auto'), layout: en('tactical', 'operator', 'minimal') }, result: {} },
  set_detection: { args: { enabled: BOOL, mode: en('sparse', 'balanced', 'dense'), densityPct: NUM, allocationStrategy: en('elastic', 'weighted') }, result: {} },
  set_map_stack: { args: { stack: ID }, result: {} },
  set_post_processing: OK_ONLY,
  control_scene: { args: { action: en('list', 'play', 'stop', 'next', 'status'), sceneId: ID }, result: {} },
  control_cctv: { args: { action: en('enable', 'disable', 'select', 'next', 'prev', 'nearest', 'focus', 'coverage', 'viewshed', 'adjust', 'projection', 'autohop'), cameraQuery: TEXT, enabled: BOOL }, result: {} },
  control_radio: place({ action: en('enable', 'disable', 'play', 'resume', 'pause', 'stop', 'next', 'previous', 'volume', 'select', 'status'), volumePct: NUM, category: ID, locationId: en(...LOCATIONS), locationQuery: TEXT, latitude: NUM, longitude: NUM, country: TEXT, stationQuery: TEXT }),
  track_entity: { args: { query: TEXT, layerId: ID }, result: {} },
  stop_tracking: OK_ONLY,
  frame_overhead: { args: { target: en('flights', 'military', 'satellites', 'vessels'), radiusKm: NUM }, result: {} },
  annotate_map: { args: { flyTo: BOOL, persist: BOOL }, result: { count: NUM } },
  clear_annotations: OK_ONLY,
  move_camera: { args: { motion: en('orbit', 'pan', 'tilt', 'rotate', 'stop'), direction: en('left', 'right', 'up', 'down'), speed: en(...SPEED), mode: en('once', 'continuous') }, result: {} },
  fly_route: { args: { speed: en(...SPEED) }, result: { count: NUM } },
  analyst_query: { args: { sortDir: en('asc', 'desc'), limit: NUM, followUp: BOOL }, result: { count: NUM } },
  next_iss_pass: { args: { latitude: NUM, longitude: NUM, minElevationDeg: NUM }, result: {} },
};

const REASON = { reason: ID };
const LAYER_EVENT = { args: { layerId: ID }, result: REASON };

const OTHER = {
  nav: {
    search: place({ query: TEXT }, SEARCH_SOURCE),
    city: place({ locationId: en(...LOCATIONS) }),
    poi: place({ kind: ID, id: ID }),
  },
  layer: { on: LAYER_EVENT, off: LAYER_EVENT, failed: LAYER_EVENT, cancelled: LAYER_EVENT, blocked: LAYER_EVENT },
  style: { change: { args: { style: ID, from: ID }, result: {} } },
  mapstack: { change: { args: { stack: ID, from: ID }, result: REASON } },
  camera: { inverted: { args: { cause: ID }, result: {} } },
  track: {
    start: { args: { layerId: ID, entityId: ID }, result: {} },
    stop: { args: { layerId: ID }, result: REASON },
  },
  select: { entity: { args: { layerId: ID, kind: ID, entityId: ID }, result: {} } },
  share: {
    link_copied: { args: { layerCount: NUM }, result: {} },
    restore: { args: {}, result: { layerCount: NUM, camera: BOOL } },
  },
  scene: {
    start: { args: { sceneId: ID }, result: {} },
    stop: { args: { sceneId: ID }, result: {} },
    load_shot: { args: { sceneId: ID, shotId: ID }, result: {} },
  },
  cctv: {
    select: { args: { cameraId: ID, layerId: ID }, result: {} },
    // No place label: the policy allows `label` only for nav/voice results (actionPolicy.test.mjs).
    group_focus: { args: { level: en('corridor', 'city', 'merged'), count: NUM }, result: {} },
  },
  ui: {
    hud_toggle: { args: { visible: BOOL }, result: {} },
    hud_visible: { args: { visible: BOOL }, result: {} },
    detection: { args: { enabled: BOOL, mode: ID }, result: {} },
    clean_view: { args: { enabled: BOOL }, result: {} },
    orbit: { args: { enabled: BOOL }, result: {} },
    camera_angle: { args: { angle: ID, degrees: NUM }, result: {} },
    globe_reset: OK_ONLY,
  },
  auth: {
    sign_in: { args: {}, result: { reason: ID } },
    sign_out: OK_ONLY,
  },
  // Mirrored admin audit rows: the audit action code and the target TYPE only,
  // never the target id, email or details.
  admin: { audit: { args: { code: ID, targetType: ID }, result: {} } },
  system: { actions_dropped: { args: { count: NUM }, result: {} } },
};

/** @type {Readonly<Record<string, {args: object, result: object}>>} code → allowlist */
export const ACTION_TABLE = Object.freeze({
  ...Object.fromEntries(Object.entries(VOICE).map(([name, spec]) => [`voice.${name}`, spec])),
  ...Object.fromEntries(Object.entries(OTHER).flatMap(([feature, actions]) => (
    Object.entries(actions).map(([name, spec]) => [`${feature}.${name}`, spec])))),
});
