// src/log/actionFacadeHooks.js
/**
 * Action Log wrappers for the control facade: `setCameraAngle`, `setHudVisible`,
 * `setDetection`, `toggleCleanView`, `setOrbit`, `hud.toggle` and the scene
 * director's `startScene`/`stopScene`/`loadShot`. Each wrapper calls the
 * original with the same `this` and arguments and returns (or throws) exactly
 * what it did; recording happens beside it and can never change the outcome.
 *
 * @module log/actionFacadeHooks
 */

const warn = (error) => console.warn(`[action-log] facade hook failed: ${error?.message || error}`);

/**
 * Replace `target[name]` with a recording wrapper; returns a restore function.
 * `describe(args, result)` → `{feature, action, args?, result?, outcome?, origin?}` or null.
 * Promise results are recorded when they settle; the original promise is returned untouched.
 */
export function wrapMethod(target, name, describe, record) {
  const original = target?.[name];
  if (typeof original !== 'function') return () => {};
  const t0 = () => Date.now();
  const wrapper = function wrapped(...args) {
    const start = t0();
    const emit = (result, error) => {
      try {
        const spec = describe(args, result, error);
        if (spec) record(spec.feature, spec.action, { ...spec, ms: t0() - start, error: error ?? spec.error });
      } catch (hookError) { warn(hookError); }
    };
    let result;
    try {
      result = original.apply(this, args);
    } catch (error) {
      emit(undefined, error);
      throw error;
    }
    if (result && typeof result.then === 'function') {
      result.then((value) => emit(value), (error) => emit(undefined, error ?? 'rejected'));
    } else {
      emit(result);
    }
    return result;
  };
  target[name] = wrapper;
  return () => { if (target[name] === wrapper) target[name] = original; };
}

const failed = (result, error) => (error !== undefined || result?.ok === false ? 'fail' : 'ok');

/**
 * Install the wrappers on whichever of the given objects exist.
 * @param {{styleManager?: object, sceneDirector?: object,
 *   actions: {recordAction: Function, recentActionId: Function}, doc?: Document}} deps
 * @returns {() => void} Restores every original method.
 */
export function installFacadeHooks({ styleManager, sceneDirector, actions, doc = globalThis.document }) {
  const restore = [];
  /** A facade call made while a voice tool runs is the voice's doing, and links to it. */
  const originOf = () => {
    const voice = actions.recentActionId('voice');
    return voice ? { origin: 'voice', cause: voice } : { origin: 'user' };
  };
  const record = (feature, action, options) => actions.recordAction(feature, action, { ...options, ...(options.origin ? {} : originOf()) });
  const hook = (target, name, describe, origin) => {
    restore.push(wrapMethod(target, name, (args, result, error) => {
      const spec = describe(args, result, error);
      return spec && { ...spec, outcome: spec.outcome ?? failed(result, error), ...(origin ? { origin } : originOf()) };
    }, record));
  };

  hook(styleManager, 'setCameraAngle', ([mode]) => ({ feature: 'ui', action: 'camera_angle', args: { angle: String(mode) } }));
  hook(styleManager, 'setHudVisible', ([mode], result) => ({ feature: 'ui', action: 'hud_visible', args: { visible: result?.visible ?? mode !== 'off' } }));
  hook(styleManager, 'setDetection', ([opts], result) => ({ feature: 'ui', action: 'detection', args: { enabled: opts?.enabled, mode: opts?.mode } }));
  hook(styleManager, 'toggleCleanView', () => ({ feature: 'ui', action: 'clean_view', args: { enabled: Boolean(doc?.body?.classList?.contains('ui-clean-view')) } }));
  hook(styleManager, 'setOrbit', ([enabled], result) => ({ feature: 'ui', action: 'orbit', args: { enabled: result?.orbiting ?? enabled } }));
  hook(styleManager?.hud, 'toggle', () => ({ feature: 'ui', action: 'hud_toggle', args: { visible: Boolean(styleManager.hud.visible) } }));

  hook(sceneDirector, 'startScene', ([sceneId]) => ({ feature: 'scene', action: 'start', args: { sceneId } }));
  hook(sceneDirector, 'stopScene', () => ({ feature: 'scene', action: 'stop', args: {} }));
  // Playback calls loadShot itself, so a shot load reads as the scene's doing, not the user's.
  hook(sceneDirector, 'loadShot', ([sceneId, shotId]) => ({ feature: 'scene', action: 'load_shot', args: { sceneId, shotId } }), 'scene');

  return () => { for (const fn of restore.splice(0).reverse()) fn(); };
}
