import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { readLayerSourceText } from './data/layerSourceText.testutil.mjs';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const ui = readLayerSourceText(new URL('./ui.js', import.meta.url));
// Radio panel wiring (tuner interaction, disclosure, panel render) now lives
// in radioPanelMixin.js (mechanical relocation — see that file's header).
const radioMixin = readFileSync(new URL('./radioPanelMixin.js', import.meta.url), 'utf8');
// setPanelCollapsed/_syncPanelCollapseButton now live in
// panelAdaptiveLayoutMixin.js (mechanical relocation from an earlier step —
// see that file's header).
const adaptiveLayoutMixin = readFileSync(new URL('./panelAdaptiveLayoutMixin.js', import.meta.url), 'utf8');
const radio = readLayerSourceText(new URL('./data/radio.js', import.meta.url));
// CockpitViewController now lives in cockpitViewController.js (mechanical
// relocation — see that file's header); its aria-expanded/hidden-toggle
// wiring moved with it.
const cockpitSrc = readLayerSourceText(new URL('./cockpitViewController.js', import.meta.url));
const rocketLaunches = readLayerSourceText(new URL('./data/rocketLaunches.js', import.meta.url));
const liveRadio = readLayerSourceText(new URL('./voice/gevLiveRadio.js', import.meta.url));
const css = readFileSync(new URL('../style.css', import.meta.url), 'utf8');
const toolSchemasSrc = readFileSync(new URL('./voice/toolSchemas.js', import.meta.url), 'utf8');
// Instruction text now lives in voiceSystemPrompt.js (mechanical relocation
// out of vite.config.js's formerly-inline literal — see that module's
// header). `voice` below reads the live exported prompt string so these
// pins still catch an accidental removal/edit of the paragraphs they check.
const { GEV_VOICE_SYSTEM_PROMPT: voice } = await import('./voice/voiceSystemPrompt.js');

// The 28-tool schema array now lives in voice/toolSchemas.js (mechanical
// relocation — vite.config.js derives GEV_REALTIME_TOOLS from it via
// toOpenAiRealtimeTools, see that file's header for why). realtimeTools()
// reproduces the exact wire shape vite.config.js sends OpenAI so every
// assertion below (tool.type, .parameters, etc.) is unchanged by the move.
const { GEV_TOOL_SCHEMAS, toOpenAiRealtimeTools } = await import('./voice/toolSchemas.js');

/** The Realtime tool array, in OpenAI's wire shape, as real data. */
function realtimeTools() {
  return toOpenAiRealtimeTools(GEV_TOOL_SCHEMAS);
}

test('Realtime schema exposes the authoritative 28-tool inventory', () => {
  const tools = realtimeTools();
  assert.equal(tools.length, 28);
  const names = tools.map((tool) => tool.name);
  assert.equal(new Set(names).size, 28, 'tool names are unique');
  assert.ok(names.includes('set_context_mode'));
  assert.ok(names.includes('control_cockpit'));
  assert.ok(names.includes('select_nearest_aircraft'));
  assert.ok(names.includes('control_radio'));
  // Every tool closes its parameter object: an open schema lets the model
  // invent arguments the runner silently drops.
  for (const tool of tools) {
    assert.equal(tool.type, 'function', `${tool.name} is not a function tool`);
    assert.equal(
      tool.parameters?.additionalProperties,
      false,
      `${tool.name} does not close additionalProperties`,
    );
    assert.ok(tool.description, `${tool.name} has no description`);
  }
});

test('the counting contract is stated in the Realtime instructions', () => {
  // Owner ruling: "near" has one meaning per state, and every count names its
  // scope. Instruction text is the only place the narration rules can live, so
  // it is pinned — a silent trim here is a silent behaviour change.
  const start = voice.indexOf('COUNTING CONTRACT');
  assert.ok(start >= 0, 'the counting contract instruction is missing');
  // One instruction per source line; the string carries escaped quotes, so take
  // the line rather than trying to match a quoted literal.
  const text = voice.slice(start, voice.indexOf('\n', start));
  assert.match(text, /Contacts is ACTIVE/, 'rule 1: active means the Contacts window');
  assert.match(text, /contactsWindow/, 'rule 1 names its mechanism');
  assert.match(text, /call set_context_mode\{mode:"contacts"\} first/);
  assert.match(text, /contactsWindow\.aircraft/);
  assert.match(text, /Contacts OFF, "nearby" means in view/, 'rule 2: off means in view');
  assert.match(text, /EVERY count names its scope in words/, 'rule 3');
  assert.match(text, /scopeLabel/, 'rule 3 names its mechanism');
  assert.match(text, /never a bare number/, 'rule 3 is stated as a prohibition too');
  assert.match(text, /VERBATIM/, 'rule 4: no estimating');
  assert.match(text, /flights layer loads where you look/, 'rule 5: the loaded-data caveat');
});

test('Context panel opening stays distinct from Contacts activation', () => {
  const start = voice.indexOf('For requests to open, show, reveal, or focus a menu/panel');
  assert.ok(start >= 0, 'panel-routing instruction is missing');
  const text = voice.slice(start, voice.indexOf('\n', start));
  assert.match(text, /"Open Context" means only set_panel_open/);
  assert.match(text, /does not activate a Context sub-mode/);
  assert.match(text, /"Open Contacts" means set_context_mode\{mode:"contacts"\}/);
  assert.match(text, /expands the parent Context panel before activating Contacts/);
});

test('nearest-aircraft selection stays out of Contacts and Cockpit', () => {
  const start = voice.indexOf('For a request to enable an aircraft layer and SELECT or FIND');
  assert.ok(start >= 0, 'nearest-aircraft selection routing instruction is missing');
  const text = voice.slice(start, voice.indexOf('\n', start));
  assert.match(text, /Turn on flights and select the closest aircraft to Austin/);
  assert.match(text, /call select_nearest_aircraft once/);
  assert.match(text, /atomically turns on the requested aircraft layer first/);
  assert.match(text, /waits for location arrival/);
  assert.match(text, /refreshes that layer for the destination viewport/);
  assert.match(text, /filters out landed\/on-ground records/);
  assert.match(text, /nearest airborne result/);
  assert.match(text, /healthy fallback feed is valid data/i);
  assert.match(text, /Do not also call fly_to_location, set_layer_visibility, analyst_query, track_entity/);
  assert.match(text, /SELECT\/FIND never implies Contacts or Cockpit/);
  assert.match(text, /set_context_mode, or control_cockpit/);

  const byName = new Map(realtimeTools().map((tool) => [tool.name, tool]));
  assert.match(byName.get('set_context_mode').description, /explicitly requests/);
  assert.match(byName.get('set_context_mode').description, /selecting an aircraft does not imply Context/i);
  assert.match(byName.get('control_cockpit').description, /explicitly requests Cockpit/);
  assert.match(byName.get('control_cockpit').description, /must not enter Cockpit/);
  assert.deepEqual(
    byName.get('fly_to_location').parameters.properties.waitForArrival.type,
    ['boolean', 'null'],
  );
  const nearest = byName.get('select_nearest_aircraft');
  // Strict-mode safe: every property required, destination fields nullable.
  assert.deepEqual(nearest.parameters.required, ['layerId', 'locationId', 'locationQuery', 'latitude', 'longitude']);
  assert.ok(nearest.parameters.properties.locationId.enum.includes(null));
  assert.deepEqual(nearest.parameters.properties.layerId.enum, ['flights', 'military']);
  assert.match(nearest.description, /Atomically/);
  assert.match(nearest.description, /exclude on-ground records/);
  assert.match(nearest.description, /fallback feeds remain usable/);
  assert.match(nearest.description, /does not open Contacts or Cockpit/);
});

test('the two Context/Cockpit tools pin their enums and required arguments', () => {
  const byName = new Map(realtimeTools().map((tool) => [tool.name, tool]));

  const contextMode = byName.get('set_context_mode');
  assert.deepEqual(contextMode.parameters.required, ['mode']);
  assert.deepEqual(
    contextMode.parameters.properties.mode.enum,
    ['off', 'contacts', 'flights', 'space-missions', 'missions'],
  );

  const cockpit = byName.get('control_cockpit');
  assert.deepEqual(cockpit.parameters.required, ['action']);
  assert.deepEqual(
    cockpit.parameters.properties.action.enum,
    ['enter', 'exit', 'previous', 'next', 'prev', 'status'],
  );
  assert.deepEqual(
    cockpit.parameters.properties.targetLayer.enum,
    ['flights', 'military', 'ais-live-vessels', 'military-installations'],
    'the layer filter must match the four Context cohorts exactly',
  );
  // aircraftClass is deliberately open (free-form class names), but still typed.
  assert.equal(cockpit.parameters.properties.aircraftClass.type, 'string');
  assert.equal(cockpit.parameters.properties.aircraftClass.enum, undefined);
});

test('the edited existing tools changed exactly as intended', () => {
  const byName = new Map(realtimeTools().map((tool) => [tool.name, tool]));

  // Edit 1: the Context panel became voice-addressable alongside set_context_mode.
  const panel = byName.get('set_panel_open');
  assert.deepEqual(
    panel.parameters.properties.panelId.enum,
    ['data-panel', 'location-bar', 'control-panel', 'cctv-panel', 'radio-panel', 'scene-panel', 'pp-toggles', 'global-context-panel'],
  );
  assert.deepEqual(panel.parameters.required, ['panelId', 'open']);

  // Edit 2: description only — the view state now reports Context and Cockpit.
  const viewState = byName.get('get_current_view_state');
  assert.match(viewState.description, /Context, Cockpit/);
  assert.deepEqual(viewState.parameters.properties, {});

  // Edit 3: dependent multi-tool navigation can wait for the destination view.
  const location = byName.get('fly_to_location');
  assert.deepEqual(location.parameters.properties.waitForArrival.type, ['boolean', 'null']);
  assert.match(location.parameters.properties.waitForArrival.description, /arrived=true/);
});

test('no unchanged Realtime tool definition drifts silently', () => {
  // Context/Cockpit parity, the dependent-location wait edit, the retired
  // `bing-road` stack leaving `set_map_stack`'s enum, the "EagleEye
  // View" display-name rebrand touching set_layer_visibility's and
  // set_visual_style's descriptions, and the Indonesia expansion adding
  // 'jakarta' plus 7 more metro cities (surabaya, bandung, medan, semarang,
  // yogyakarta, makassar, denpasar) to the locationId enum of
  // fly_to_location, select_nearest_aircraft, and control_radio are the
  // known schema changes.
  // Everything else must be byte-identical: an unnoticed edit
  // to a shipped tool changes
  // model behavior in production with nothing in review to catch it.
  //
  // If this fails and the change was deliberate, re-derive the digest and say
  // in the mic-test brief which tools moved — the session cache busts on any
  // schema change.
  const TOUCHED = new Set([
    'set_context_mode',
    'control_cockpit',
    'set_panel_open',
    'get_current_view_state',
    'fly_to_location',
    'select_nearest_aircraft',
    'set_map_stack',
    'set_layer_visibility',
    'set_visual_style',
    'control_radio',
  ]);
  const unchanged = realtimeTools()
    .filter((tool) => !TOUCHED.has(tool.name))
    .sort((a, b) => a.name.localeCompare(b.name));
  assert.equal(unchanged.length, 18);
  const digest = createHash('sha256')
    .update(JSON.stringify(unchanged))
    .digest('hex')
    .slice(0, 16);
  assert.equal(digest, 'f85fe5efacf529bc', 'an unchanged Realtime tool definition drifted');
});

test('Radio volume and mission speed share the Sharpen slider visual language', () => {
  for (const id of ['cockpit-radio-volume', 'context-radio-mini-volume', 'radio-volume']) {
    assert.match(
      html,
      new RegExp(`id="${id}"[^>]*class="gev-quantitative-slider"[^>]*type="range"`),
    );
  }
  assert.match(
    rocketLaunches,
    /id="space-mission-replay-speed" class="gev-quantitative-slider" type="range" min="0\.25" max="4" step="0\.25" value="1"/,
  );
  assert.match(rocketLaunches, /class="gev-slider-value"[^>]*data-mission-replay-speed-output/);
  assert.match(css, /\.gev-quantitative-slider\s*\{[\s\S]*?min-width: 0;[\s\S]*?height: 18px;/);
  assert.match(css, /\.gev-quantitative-slider::-webkit-slider-runnable-track\s*\{[\s\S]*?height: 3px;[\s\S]*?background: rgba\(255, 255, 255, 0\.08\);/);
  assert.match(css, /\.gev-quantitative-slider::-webkit-slider-thumb\s*\{[\s\S]*?width: 10px;[\s\S]*?height: 10px;[\s\S]*?border-radius: 50%;[\s\S]*?background: var\(--accent\);/);
  assert.match(css, /\.gev-quantitative-slider:focus-visible\s*\{[\s\S]*?outline: 1px solid/);
  assert.match(css, /\.gev-quantitative-slider:disabled\s*\{[\s\S]*?opacity: \.42;[\s\S]*?cursor: not-allowed;/);
  assert.match(css, /\.gev-slider-value\s*\{[\s\S]*?color: var\(--accent\);[\s\S]*?font-size: 9px;/);
  assert.doesNotMatch(css, /#space-mission-panel \[data-mission-replay-speed\]::-webkit-slider-thumb/);
});

test('Radio is nested inside Context with separate disclosure and power controls', () => {
  const contextStart = html.indexOf('id="global-context-panel"');
  const radioStart = html.indexOf('id="radio-panel"');
  const contextEnd = html.indexOf('\n  </aside>', contextStart);
  assert.ok(contextStart >= 0 && radioStart > contextStart && radioStart < contextEnd);
  assert.match(html, /id="radio-panel"[^>]*data-panel-id="radio-panel"/);
  assert.match(html, /aria-label="Radio playback"/);
  assert.match(html, /id="context-radio-toggle-btn"[^>]*aria-expanded="false"[^>]*aria-controls="context-radio-mini"/);
  assert.doesNotMatch(html, /id="context-radio-toggle-btn"[^>]*aria-pressed=/);
  assert.match(html, /id="context-radio-mini"[^>]*aria-label="Compact Radio controls"[^>]*hidden/);
  assert.match(html, /id="context-radio-mini-enable-btn"[^>]*aria-pressed="false"/);
  assert.match(html, /id="context-radio-details-btn"[^>]*aria-expanded="false"[^>]*aria-controls="radio-panel"/);
  assert.match(html, /id="context-radio-details-btn"[\s\S]*?<span class="material-symbols-outlined" aria-hidden="true">open_in_full<\/span>/);
  assert.match(html, /id="context-radio-mini-close-btn"[^>]*aria-label="Close compact Radio controls"/);
  assert.match(html, /id="context-radio-mini-(?:prev|play|next)-btn"/);
  assert.match(html, /id="context-radio-mini-volume"/);
  assert.match(html, /id="cockpit-radio-panel"[^>]*aria-label="Compact Cockpit Radio controls"[^>]*hidden/);
  assert.match(html, /id="cockpit-radio-enable-btn"[^>]*aria-pressed="false"/);
  assert.match(html, /id="cockpit-radio-(?:prev|play|next)-btn"/);
  assert.match(html, /id="cockpit-radio-volume"/);
  assert.match(html, /id="radio-tuner"[^>]*hidden/);
  assert.match(html, /id="radio-tuner-band-label">DIRECTORY BAND/);
  assert.match(html, /id="radio-tuner-slider"[^>]*type="range"/);
  assert.match(html, /id="radio-tuner-needle"[^>]*aria-hidden="true"/);
  assert.match(html, /SNAPS TO AVAILABLE STATIONS/);
  assert.match(html, /class="radio-tuner-scale" aria-hidden="true"><\/div>/);
  assert.match(html, /DIRECTORY: RADIO BROWSER/);
  assert.match(html, /Audio connects directly to the broadcaster/);
  assert.doesNotMatch(html, /radio-(?:favicon|visualizer|spectrum)/i);
  assert.match(css, /#radio-tuner-slider::-(?:webkit-slider-thumb|moz-range-thumb)/);
  assert.match(css, /\.radio-tuner\.is-static/);
  assert.match(css, /\.radio-tuner-tick\s*\{/);
  assert.doesNotMatch(css, /radio-tuner-scale-(?:left|right)/);
  assert.match(css, /\.radio-tuner-needle\s*\{[\s\S]*?transition: left \.18s ease-out;/);
  assert.match(css, /\.radio-tuner\.is-dragging \.radio-tuner-needle,[\s\S]*?\.radio-tuner\.is-dragging \.radio-tuner-tick\s*\{\s*transition: none;/);
  assert.match(css, /\.radio-tuner\s*\{[\s\S]*?max-width: 100%;[\s\S]*?overflow: hidden;/);
  assert.match(css, /#radio-tuner-slider\s*\{[\s\S]*?max-width: 100%;[\s\S]*?touch-action: none;/);
  assert.match(css, /#title-bar\.radio-broadcasting \.title-logo::before/);
  assert.match(css, /#title-bar\.radio-broadcasting \.title-logo::after/);
  assert.match(css, /--radio-broadcast-opacity: \.17/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)[\s\S]*?\.radio-tuner-needle,[\s\S]*?\.radio-tuner-tick\s*\{\s*transition: none;/);
  assert.doesNotMatch(radioMixin, /_radioTunerCameraRemove = this\.viewer\?\.camera\?\.changed/);
  assert.match(radioMixin, /classList\.toggle\('radio-broadcasting', state\.audioState === 'playing'\)/);
  assert.match(radioMixin, /callLayerMethod\('radio', 'cycleStation', direction, \{[\s\S]*?rotate,[\s\S]*?stationIds:/);
  const cycleStart = radioMixin.indexOf('const cycleRadio = (direction, { rotate = true } = {}) =>');
  const cycleMethod = radioMixin.slice(cycleStart, radioMixin.indexOf('const toggleRadio', cycleStart));
  assert.doesNotMatch(cycleMethod, /refreshTunerBand/);
  assert.match(radioMixin, /_radioTunerBandPinnedForNavigation = true/);
  assert.match(radioMixin, /viewer\?\.canvas\?\.addEventListener\('pointerdown', releaseNavigationBand/);
  assert.match(radioMixin, /callLayerMethod\('radio', 'previewTuningStation', station\?\.id \|\| null, \{ rotate \}\)/);
  assert.match(radioMixin, /tunerPreview\(\{ coordinate: this\._radioTunerCoordinate, rotate: commit \}\)/);
  assert.match(radioMixin, /callLayerMethod\('radio', 'cancelTuning'\)/);
  assert.match(ui, /classList\.remove\('radio-broadcasting'\)/);
  assert.match(radioMixin, /callLayerMethod\('radio', 'getTunerStations', 750\)/);
  assert.match(radioMixin, /radioTunerPointerPosition\(/);
  assert.doesNotMatch(css, /#right-context-rail\s*>\s*#radio-panel/);
  assert.match(css, /#global-context-panel #radio-panel\.collapsed/);
  assert.doesNotMatch(css, /\.context-radio-dock\.active:hover \.context-radio-mini/);
  assert.doesNotMatch(css, /\.context-radio-dock\.active:focus-within \.context-radio-mini/);
  assert.match(css, /#right-context-rail #global-context-panel:not\(\.collapsed\) \.context-mode-view,[\s\S]*?#right-context-rail #global-context-panel:not\(\.collapsed\) #radio-panel\s*\{[\s\S]*?flex: 0 0 auto;/);
});

test('panel collapse is presentation-only and Radio exposes explicit voice playback controls', () => {
  const start = adaptiveLayoutMixin.lastIndexOf('\n  setPanelCollapsed(panelId');
  const method = adaptiveLayoutMixin.slice(start);
  assert.doesNotMatch(method, /stopRadio|stopPlayback|setEnabled\('radio'/);
  // Tool schema strings now live in toolSchemas.js (mechanical relocation).
  assert.match(toolSchemasSrc, /'radio-panel'/);
  assert.match(toolSchemasSrc, /'radio'/);
  assert.match(toolSchemasSrc, /name:\s*'control_radio'/);
  assert.match(toolSchemasSrc, /enum:\s*\['enable', 'disable', 'play', 'resume', 'pause', 'stop', 'next', 'previous', 'volume', 'select', 'status'\]/);
  const enableStart = radioMixin.lastIndexOf('\n  _initRadioPanel()');
  const enableMethod = radioMixin.slice(enableStart, radioMixin.indexOf('\n  _renderRadioState(state)', enableStart));
  assert.doesNotMatch(enableMethod, /playSelectedRadio|togglePlayback\(\).*radio-enable/i);
  assert.match(enableMethod, /contextRadioToggleBtn/);
  assert.match(enableMethod, /contextRadioMiniEnableBtn/);
  assert.match(enableMethod, /contextRadioDetailsBtn/);
  assert.match(enableMethod, /contextRadioMiniCloseBtn/);
  assert.match(enableMethod, /contextRadioMiniPlayBtn/);
  const disclosureStart = enableMethod.indexOf('this._contextRadioToggleBtn?.addEventListener');
  const disclosureEnd = enableMethod.indexOf("this._radioFilter?.addEventListener", disclosureStart);
  const disclosureBindings = enableMethod.slice(disclosureStart, disclosureEnd);
  assert.ok(disclosureStart >= 0 && disclosureEnd > disclosureStart, 'compact Radio disclosure bindings are missing');
  assert.doesNotMatch(disclosureBindings, /toggleRadio\(this\._contextRadioToggleBtn\)/);
  assert.match(enableMethod, /toggleRadio\(this\._contextRadioMiniEnableBtn\)/);
  assert.match(disclosureBindings, /contextRadioMiniCloseBtn[\s\S]*?setRadioDisclosure\(false, \{ returnFocus: true \}\)/);
  assert.match(disclosureBindings, /contextRadioDetailsBtn[\s\S]*?setPanelCollapsed\('radio-panel', false, \{ explicit: true \}\)/);
  assert.match(
    disclosureBindings,
    /contextRadioToggleBtn[\s\S]*?!contextPanel\.classList\.contains\('collapsed'\)[\s\S]*?setRadioDisclosure\(false\)[\s\S]*?setPanelCollapsed\('radio-panel', false, \{ explicit: true \}\)[\s\S]*?_revealRadioPanelInsideContext/,
  );
  assert.doesNotMatch(disclosureBindings, /setPanelCollapsed\('radio-panel', !/);
  assert.match(cockpitSrc, /setAttribute\('aria-expanded', String\(/);
  assert.match(cockpitSrc, /\.hidden = !/);
  assert.doesNotMatch(method, /panelId === 'global-context-panel'[\s\S]*?this\._radioState\?\.enabled[\s\S]*?setPanelCollapsed\('radio-panel', false\)/);
});

test('expanded Context routes its Radio icon to the embedded section and keeps collapsed Context compact', () => {
  const revealStart = radioMixin.indexOf('\n  async _revealRadioPanelInsideContext');
  const revealEnd = radioMixin.indexOf('\n  /**', revealStart + 10);
  const revealMethod = radioMixin.slice(revealStart, revealEnd);
  assert.ok(revealStart >= 0 && revealEnd > revealStart, 'embedded Radio reveal helper is missing');
  assert.match(revealMethod, /requestAnimationFrame\(\(\) => requestAnimationFrame/);
  assert.match(revealMethod, /scroller\.scrollTo\(\{ top: next, behavior: reducedMotion \? 'auto' : 'smooth' \}\)/);
  assert.match(revealMethod, /focus\?\.\(\{ preventScroll: true \}\)/);
  assert.doesNotMatch(revealMethod, /setEnabled|togglePlayback|selectStation|setContextMode/);

  const syncStart = radioMixin.indexOf('\n  _syncContextRadioLauncherState()');
  const syncEnd = radioMixin.indexOf('\n  /**', syncStart + 10);
  const syncMethod = radioMixin.slice(syncStart, syncEnd);
  assert.ok(syncStart >= 0 && syncEnd > syncStart, 'Context Radio launcher state sync is missing');
  assert.match(syncMethod, /contextExpanded[\s\S]*?aria-controls', 'radio-panel'[\s\S]*?aria-expanded', String\(radioExpanded\)/);
  assert.match(syncMethod, /aria-controls', 'context-radio-mini'[\s\S]*?aria-expanded', String\(compactOpen\)/);
  const renderStart = radioMixin.indexOf('\n  _renderRadioState(state)');
  const renderMethod = radioMixin.slice(renderStart, radioMixin.indexOf('\n  _renderRadioTuner', renderStart));
  assert.match(renderMethod, /this\._syncContextRadioLauncherState\(\)/);
  assert.doesNotMatch(renderMethod, /compact Radio controls/);
  assert.doesNotMatch(renderMethod, /_contextRadioToggleBtn\.setAttribute\('aria-(?:controls|expanded|label)'/);
});

test('Radio disclosure is explicit, starts closed while off, and preserves playback state', () => {
  const renderStart = radioMixin.indexOf('\n  _renderRadioState(state)');
  const renderMethod = radioMixin.slice(renderStart, radioMixin.indexOf('\n  _renderRadioTuner', renderStart));
  assert.ok(renderStart >= 0, 'Radio render method is missing');
  assert.doesNotMatch(renderMethod, /setPanelCollapsed\('radio-panel', true\).*stopPlayback/s);
  assert.doesNotMatch(renderMethod, /_radioMiniExpanded\s*=\s*false.*audioState === 'playing'/s);
  assert.match(ui, /contextRadioDetailsBtn/);
  const syncStart = adaptiveLayoutMixin.indexOf('\n  _syncPanelCollapseButton(panelEl)');
  const syncMethod = adaptiveLayoutMixin.slice(syncStart, adaptiveLayoutMixin.indexOf('\n  /**', syncStart + 10));
  assert.doesNotMatch(syncMethod, /contextRadioDetailsBtn[\s\S]*?(?:aria-label|textContent|\.title)/);
});

test('successful explicit user playback hands the speaker from voice to Radio', () => {
  const playStart = radio.indexOf('async function playSelectedRadio');
  const playMethod = radio.slice(playStart, radio.indexOf('\n/**', playStart + 10));
  const confirmedPlaying = playMethod.indexOf("_audioState = 'playing'");
  const takeoverSignal = playMethod.indexOf("if (origin === 'user') emitPlaybackControl('play', origin, ownedAttemptId)");
  assert.ok(confirmedPlaying >= 0 && takeoverSignal > confirmedPlaying);
  assert.match(radio, /startPlayback: \(\) => playSelectedRadio\(\{ origin: 'voice', attemptId: options\.attemptId \}\)/);
  assert.match(radio, /selectRadioStation\(stationId, \{ autoplay: true, origin: 'user' \}\)/);
  assert.match(radioMixin, /callLayerMethod\('radio', 'togglePlayback', \{ origin: 'user' \}\)/);
  assert.match(radioMixin, /callLayerMethod\('radio', 'cycleStation', direction, \{[\s\S]*?origin: 'user'/);
  assert.match(radioMixin, /callLayerMethod\('radio', 'commitTuningStation', station\.id, \{ origin: 'user' \}\)/);
  assert.match(liveRadio, /event\.action === 'play' && isActive\?\.\(\)[\s\S]*?stopVoice\?\.\(\)/);
});
