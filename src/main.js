import * as Cesium from 'cesium';
import { StyleManager } from './ui.js';
import { flyToDefault } from './camera.js';
import { DataLayerManager } from './data/manager.js';
import localDataLayers from './data/localLayers.js';
import { LAYER_METADATA } from './data/layerMetadata.js';
import { LAYER_STATE_REGISTRY } from './data/layerState.js';
import { registerDataCredits } from './data/dataCredits.js';
import { SceneDirector } from './scenes/director.js';
import { initGevLiveVoice } from './voice/gevLiveSetup.js';
import { DEFAULT_BOOT_STACK, MapStackController } from './mapStackController.js';
import { enableAnnotationDraping, initAnnotations } from './annotations/index.js';
import { initLogoGaze } from './logoGaze.js';
import { initShell } from './shell/shellController.js';
import { initCameraInspector } from './shell/cameraInspector.js';
import { initCockpitCloudEffects } from './cockpitCloudEffects.js';
import {
  installRenderGovernor,
  getRenderGovernorDiagnostics,
  governorRequestRender,
  holdContinuousRender,
  releaseContinuousRender,
} from './renderGovernor.js';
import { installScopeMask } from './scopeMask.js';
import { initFirstRunExperience } from './firstRunExperience.js';
import { applyIonAccessToken, loadPhotorealisticTileset } from './mapStartup.js';
import { startPhotorealBackgroundLoad } from './photorealBackgroundLoad.js';
import { runStorageKeyMigrations } from './storageKeyMigration.js';
import { waitForFirstFrame, composeSplashReadiness } from './splashGate.js';
import { BOOT_MARKS, finalizeBootTiming, markBoot } from './bootTiming.js';
import { installClientLog } from './log/clientLog.js';
import { installActionLog } from './log/actionLog.js';
import { installActionLogging } from './log/actionListeners.js';
import { installLayerHealthLog } from './log/layerHealthLog.js';
import { applyAccountLocks, mountAccountChrome, resolveAccountAccess } from './auth/accountChrome.js';
import './auth/accountChrome.css';

// First statement of the entry chunk's module scope. ES imports evaluate
// BEFORE the module body, so this mark lands at the END of eager parse+eval —
// its own startTime (measured from timeOrigin) IS the eager-eval cost, which
// is why `boot:phase:eager-eval` spans timeOrigin→here rather than starting
// here. The span from here to `init-start` is only the synchronous body work.
markBoot(BOOT_MARKS.MODULE_EVAL);

// Uncaught errors and app events go to the owner's Server Log (/admin).
installClientLog({ version: import.meta.env.GEV_APP_VERSION });
installActionLog({ client: { version: import.meta.env.GEV_APP_VERSION } });

// One-time carry-forward of pre-rebrand `godsEyeView.*` localStorage keys
// onto the current `gev:*` convention — must run before any layer/panel
// touches its own storage key, so nothing races ahead and re-populates a
// "new" key from defaults before the legacy value has a chance to migrate.
runStorageKeyMigrations();

initLogoGaze();

/**
 * Extract a human-readable error message from any thrown value.
 * Handles Error objects, strings, and plain objects with message/error fields.
 * @param {*} error — caught exception value
 * @returns {string} best-effort error description
 */
function describeError(error) {
  if (!error) return 'Unknown initialization error';
  if (error instanceof Error) {
    if (error.message && error.message.trim()) return error.message.trim();
    return error.name || 'Initialization error';
  }
  if (typeof error === 'string' && error.trim()) return error.trim();
  if (typeof error === 'object') {
    const maybeMessage = String(error.message || error.error || '').trim();
    if (maybeMessage) return maybeMessage;
    try {
      const serialized = JSON.stringify(error);
      if (serialized && serialized !== '{}') return serialized;
    } catch {
      // ignore serialization error
    }
  }
  return String(error);
}

/**
 * EAGLEEYE VIEW — Main Entry Point
 * Initializes CesiumJS with Google Photorealistic 3D Tiles,
 * style system, intelligence HUD, location presets, and share links.
 */
async function init() {
  markBoot(BOOT_MARKS.INIT_START);
  const loadingScreen = document.getElementById('loading-screen');
  const loaderStatus = loadingScreen.querySelector('.loader-status');

  try {
    // The server only serves this page to a signed-in account; toggles it lacks
    // (layers / ai / premium) are locked in the UI and on the fetch path — see
    // src/auth/accountChrome.js and src/app-access/. Admins hold every toggle.
    loaderStatus.textContent = 'Checking account...';
    const account = await resolveAccountAccess();
    if (account.redirect) {
      window.location.replace(account.redirect);
      return;
    }
    mountAccountChrome(account);

    loaderStatus.textContent = 'Configuring viewer...';

    // A server-side Google key provides Google 3D plus Google geocoding through
    // same-origin proxies (/api/google/*); the browser only learns that the key
    // exists, never its value. Cesium ion can host the same 3D tiles and also
    // powers Bing/world-terrain stacks.
    const cesiumToken = account.keyedBasemaps ? import.meta.env.CESIUM_ION_TOKEN : undefined;
    const googleProxyAvailable = account.keyedBasemaps && import.meta.env.GOOGLE_MAPS_PROXY_AVAILABLE === true;
    window.__GOOGLE_MAPS_PROXY_AVAILABLE__ = googleProxyAvailable;

    // Create the Cesium viewer with minimal chrome
    const viewer = new Cesium.Viewer('cesiumContainer', {
      timeline: false,
      animation: false,
      baseLayerPicker: false,
      geocoder: false,
      homeButton: false,
      sceneModePicker: false,
      navigationHelpButton: false,
      fullscreenButton: false,
      vrButton: false,
      selectionIndicator: false,
      infoBox: false,
      baseLayer: false,
      // Visible attribution container — Google Maps / 3D Tiles credits are
      // required by Google's Terms of Service, so they must be shown (styled
      // subtly via #cesium-credits). The credit line stays visible in
      // clean-view AND recording modes too (ToS requires attribution while the
      // content is displayed — those are the exact modes used to record
      // demos), including the "Data attribution" link that opens the per-layer
      // license popover.
      creditContainer: (() => {
        const el = document.createElement('div');
        el.id = 'cesium-credits';
        document.body.appendChild(el);
        return el;
      })(),
      // No MSAA: anti-aliasing comes from FXAA below. See the note there.
      msaaSamples: 1,
      contextOptions: {
        webgl: {
          preserveDrawingBuffer: true,
        },
      },
    });

    // Cap the default render loop at 60 fps. Cesium's loop otherwise runs at
    // the display's refresh rate — 120 Hz on ProMotion panels — doubling GPU
    // and CPU burn for zero visual benefit in a map app whose animation
    // cadences (poll interpolation, trail fades, style crossfades) are all
    // designed against wall-clock time, not frame count. Measured on the
    // 2026-08-05 perf investigation as a strict halving of idle burn on
    // 120 Hz hardware; a no-op on 60 Hz displays. (perf item 2)
    viewer.targetFrameRate = 60;

    // FXAA instead of 4x MSAA: MSAA alone held an EMPTY scene to ~43 renders/s
    // on an AMD Radeon Pro 555X (60 without it) and traffic+CCTV at 1920x1000
    // to ~28/s; FXAA gives ~40/s there with no visible difference on the
    // photoreal map (A/B screenshots, docs/DECISIONS.md 2026-11-07).
    viewer.scene.postProcessStages.fxaa.enabled = true;

    markBoot(BOOT_MARKS.VIEWER_CREATED);

    // Register per-layer data attribution into the "Data attribution" popover.
    // Required by each source's license (ODbL, CC BY-NC-SA, NASA FIRMS, etc.);
    // strings are verbatim from DATA_SOURCES.md. Static + always-present in the
    // expandable bottom-left credit lightbox (showOnScreen=false), so they never
    // clutter the on-globe line. See docs/pre-ship-audit-2026-07-01.md H11.
    registerDataCredits(viewer);

    // Hide Cesium's default globe until the boot stack is applied below: while
    // Google Photorealistic 3D is the active stack it provides its own globe at
    // all LODs, and the default globe's 2D imagery clips through 3D tile
    // buildings at close range. (Esri/OSM stacks turn the globe back on.)
    viewer.scene.globe.show = false;

    // Keep a sky behind Google 3D Tiles, but soften Cesium's high-intensity
    // default atmosphere. With the globe hidden its bright limb otherwise
    // reads as a hard cyan seam where distant photoreal tiles meet the sky.
    viewer.scene.skyAtmosphere.show = true;
    viewer.scene.skyAtmosphere.atmosphereLightIntensity = 18;
    viewer.scene.skyAtmosphere.saturationShift = -0.12;
    viewer.scene.skyAtmosphere.brightnessShift = -0.08;

    loaderStatus.textContent = googleProxyAvailable || cesiumToken
      ? 'Loading globe...'
      : 'Loading keyless globe...';
    // The Bing boot stack and ion terrain read Cesium's default ion token; the
    // photoreal load that used to set it on the way now runs in the background.
    applyIonAccessToken(Cesium, cesiumToken);

    const mapStackController = new MapStackController(viewer, {
      // Arrives later through startPhotorealBackgroundLoad (below).
      googleTileset: null,
      cesiumToken,
      initialStack: DEFAULT_BOOT_STACK,
      // Task 5 (height-datum fix): rebroadcast stack changes as a window
      // CustomEvent so data layers (CCTV per-regime ground resolution) can
      // react without coupling MapStackController to layer modules. Fires on
      // 'switching'/'ready'/'error'; listeners derive the surface regime from
      // live scene state, so intermediate emissions are harmless.
      onChange: (state) => {
        window.dispatchEvent(new CustomEvent('gev:map-stack-changed', { detail: state }));
      },
      onError: (message) => console.warn('[MapStack]', message),
    });

    // Google Photorealistic 3D loads behind the visible app: the boot basemap
    // is a globe imagery stack and the tileset is created hidden, so the
    // splash no longer waits for it (DECISIONS 2026-12-02). Until it lands the
    // controller treats the photoreal stack as pending — picking it waits for
    // the load. The `photoreal` boot phase is now a background row.
    markBoot(BOOT_MARKS.PHOTOREAL_START);
    const photorealReady = startPhotorealBackgroundLoad({
      load: (credentials) => loadPhotorealisticTileset(Cesium, credentials),
      credentials: { googleProxyAvailable, cesiumToken },
      scene: viewer.scene,
      mapStackController,
      onTileset: enableAnnotationDraping,
    });
    void photorealReady.finally(() => markBoot(BOOT_MARKS.PHOTOREAL_END));

    loaderStatus.textContent = 'Initializing system...';
    markBoot(BOOT_MARKS.MAPSTACK_START);
    // Bing with labels when the ion token is configured, keyless Esri otherwise.
    await mapStackController.activateBootStack();
    markBoot(BOOT_MARKS.MAPSTACK_END);

    // Initialize the style manager (post-processing, HUD, locations, share links)
    markBoot(BOOT_MARKS.UI_START);
    const styleManager = new StyleManager(viewer, { mapStackController });
    markBoot(BOOT_MARKS.UI_END);
    // The previous multi-canvas weather compositor remains disabled. Cockpit
    // clouds use a separate, capped low-resolution GPU pass that never attaches
    // Cesium fog or post-process stages and is fully stopped in map mode.
    const weatherEffects = null;
    const cockpitCloudEffects = initCockpitCloudEffects(viewer);

    // If no share link state, do default fly-to Jakarta
    if (!styleManager.hasShareState) {
      loaderStatus.textContent = 'Flying to Jakarta, Indonesia...';
      flyToDefault(viewer);
    } else {
      loaderStatus.textContent = 'Restoring shared view...';
    }

    // Initialize data layer manager
    const dataManager = new DataLayerManager(viewer, {
      allowQaRegistration: import.meta.env.DEV,
    });
    // Before any registration/restore, so no saved or shared layer turns on.
    applyAccountLocks(account, { dataManager, mapStackController, toggleList: document.getElementById('data-toggles') });
    // All 13 data layers are lazy-registered: nothing but the layers a user
    // actually enables (or has saved as enabled) is downloaded/parsed.
    // `_ensureModuleResolved` in manager.js calls each module's own
    // `attachDataManager()` automatically the moment it first resolves, so
    // no explicit post-register `attachDataManager()` call is needed here
    // (rocket-launches and military-awareness used to need one eagerly).
    dataManager.registerLazy({
      ...LAYER_METADATA.earthquakes,
      loader: () => import('./data/earthquakes.js').then((m) => m.default),
    });
    dataManager.registerLazy({
      ...LAYER_METADATA.bikeshare,
      loader: () => import('./data/bikeshare.js').then((m) => m.default),
    });
    dataManager.registerLazy({
      ...LAYER_METADATA['ais-live-vessels'],
      loader: () => import('./data/aisLiveVessels.js').then((m) => m.default),
    });
    dataManager.registerLazy({
      ...LAYER_METADATA['rocket-launches'],
      loader: () => import('./data/rocketLaunches.js').then((m) => m.default),
    });
    dataManager.registerLazy({
      ...LAYER_METADATA['military-installations'],
      loader: () => import('./data/militaryInstallations.js').then((m) => m.default),
    });
    dataManager.registerLazy({
      ...LAYER_METADATA.satellites,
      loader: () => import('./data/satellites.js').then((m) => m.default),
    });
    dataManager.registerLazy({
      ...LAYER_METADATA.traffic,
      loader: () => import('./data/traffic.js').then((m) => m.default),
    });
    dataManager.registerLazy({
      ...LAYER_METADATA.flights,
      loader: () => import('./data/flights.js').then((m) => m.default),
    });
    dataManager.registerLazy({
      ...LAYER_METADATA.military,
      loader: () => import('./data/militaryFlights.js').then((m) => m.default),
    });
    dataManager.registerLazy({
      ...LAYER_METADATA['military-awareness'],
      loader: () => import('./data/militaryAwareness.js').then((m) => m.default),
    });
    dataManager.registerLazy({
      ...LAYER_METADATA.cctv,
      loader: () => import('./data/cctv.js').then((m) => m.default),
    });
    dataManager.registerLazy({
      ...LAYER_METADATA.radio,
      loader: () => import('./data/radio.js').then((m) => m.default),
    });
    for (const layer of localDataLayers) {
      dataManager.register(layer);
    }
    // Restoration starts only after the complete production registry is sealed.
    dataManager.finalizeRegistrations(LAYER_STATE_REGISTRY);
    // Separates registration (cheap, eager) from activation (the per-layer
    // marks below), so a slow boot can be attributed to one or the other.
    markBoot(BOOT_MARKS.DATA_REGISTERED);
    if (import.meta.env.DEV) {
      window.__gevQaRegisterLayer = (targetManager, layerModule) => {
        if (targetManager !== dataManager) throw new Error('QA layer manager mismatch');
        return dataManager.registerForQa(layerModule);
      };
      window.__gevQaUnregisterLayer = (targetManager, layerId) => {
        if (targetManager !== dataManager) throw new Error('QA layer manager mismatch');
        return dataManager.unregisterForQa(layerId);
      };
    }
    dataManager.buildTogglePanel(document.getElementById('data-toggles'));
    // Layer faults (timeouts, unavailable sources) reach the owner's Server Log, not just the console.
    installLayerHealthLog(dataManager);
    styleManager.attachDataManager(dataManager);
    initShell({ viewer, dataManager, mapStackController });
    initCameraInspector({ dataManager, styleManager });

    // Initialize deterministic scene playback for social clip capture
    const sceneDirector = new SceneDirector(viewer, styleManager, dataManager);

    // Initialize the voice "whiteboard" annotation engine (world-space renderer)
    const annotations = initAnnotations({ viewer, tileset: mapStackController.googleTileset });
    installActionLogging({ viewer, dataManager, styleManager, sceneDirector, annotations });

    // Keep startup chrome truthful: the cover lifts once the shared camera and
    // visual/panel restore have finished — ANDed with the scene's actual first
    // painted frame (not a flat timer; see splashGate.js for why) plus a short
    // minimum-visible floor so the splash never flashes on an unusually fast
    // boot. Saved layers (CCTV etc.) are deliberately NOT part of this gate:
    // they keep restoring behind the visible app, with their own loading chips,
    // until the full `initialRestorePromise` aggregate settles.
    void styleManager.initialViewReadyPromise
      .finally(() => markBoot(BOOT_MARKS.VIEW_READY));
    const splashReadiness = composeSplashReadiness({
      viewReadyPromise: styleManager.initialViewReadyPromise,
      firstFramePromise: waitForFirstFrame(viewer.scene)
        .then(() => { markBoot(BOOT_MARKS.FIRST_FRAME); }),
    });
    // The boot window closes on the LAST of [splash lifted, saved layers
    // restored] — not on the splash alone. Saved layers deliberately keep
    // restoring behind the visible app (see the comment below), so closing at
    // splash-hide would discard the per-layer phase marks that are the whole
    // point of measuring a restore. After this resolves, the data manager's
    // phase seam is a branch on a false boolean, which is the "instrumentation
    // must not change boot timing" guarantee as a cost you can read.
    void Promise.allSettled([splashReadiness, styleManager.initialRestorePromise])
      .then(() => finalizeBootTiming());
    void splashReadiness.finally(() => {
      loadingScreen.classList.add('hidden');
      markBoot(BOOT_MARKS.SPLASH_HIDDEN);
      // Reveal only after the loading cover has yielded. transitionend can be
      // absent under reduced motion, so a bounded fallback makes this reliable.
      let firstRunRevealed = false;
      const revealFirstRun = () => {
        if (firstRunRevealed) return;
        firstRunRevealed = true;
        // dataManager is passed explicitly: the globe missions enable bundled
        // keyless layers through it, and reaching for styleManager._dataManager
        // would make a private field part of this feature's contract.
        initFirstRunExperience({ styleManager, dataManager });
      };
      loadingScreen.addEventListener('transitionend', revealFirstRun, { once: true });
      setTimeout(revealFirstRun, 900);
    });

    // Expose for debugging
    // Idle render governor: flips the scene into requestRenderMode whenever
    // nothing animates per frame. Installed AFTER every module above has had
    // its chance to register pre-install holds. (perf wave 2)
    installRenderGovernor(viewer);

    // The explicit scope mask replaces the emergent six-pass artifact —
    // see src/scopeMask.js. Installed before the UI so the DISPLAY-rail
    // toggle finds it live.
    installScopeMask(viewer);

    // The follow camera recomputes the tracked target's dead-reckon position
    // every frame — tracking anything is a per-frame animation. (perf wave 2)
    viewer.trackedEntityChanged.addEventListener(() => {
      if (viewer.trackedEntity) holdContinuousRender('tracked-entity');
      else releaseContinuousRender('tracked-entity');
    });

    // Hidden-state suspension (perf wave 2): when the window/tab is hidden,
    // stop the default render loop outright — a hidden canvas repaints for
    // nobody, and browser rAF throttling still lets throttled frames burn
    // GPU. Holder/data state is untouched, so return is seamless: restore
    // the loop, refresh the one DOM surface we gated, render a frame.
    const syncVisibilitySuspension = () => {
      const hidden = document.hidden;
      viewer.useDefaultRenderLoop = !hidden;
      cockpitCloudEffects?.setSuspended?.(hidden);
      if (!hidden) {
        if (dataManager._panelRefreshPendingOnVisible) {
          dataManager._panelRefreshPendingOnVisible = false;
          dataManager._refreshTogglePanel();
        }
        governorRequestRender('visibility-restore');
      }
    };
    document.addEventListener('visibilitychange', syncVisibilitySuspension);
    // Apply the CURRENT state too — bootstrap can complete while the tab is
    // already hidden, and waiting for the next transition would leave the
    // loop burning behind a hidden tab. (perf wave 2 fix)
    syncVisibilitySuspension();

    window.__godsEyeView = {
      viewer,
      styleManager,
      // A getter: the tileset arrives after boot, and the controller owns it
      // (the premium lock clears it there).
      get tileset() { return mapStackController.googleTileset ?? null; },
      dataManager,
      sceneDirector,
      mapStackController,
      annotations,
      weatherEffects,
      cockpitCloudEffects,
      getRenderGovernorDiagnostics,
      requestRender: governorRequestRender,
    };
    if (account.voice) {
      window.__godsEyeView.voiceCommands = initGevLiveVoice({ viewer, styleManager, dataManager, sceneDirector, annotations });
    }

  } catch (error) {
    console.error("EagleEye View initialization failed:", error);
    loaderStatus.textContent = `Error: ${describeError(error)}`;
    loaderStatus.style.color = '#ff4444';
  }
}

init();
