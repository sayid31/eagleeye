import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const strip = (name) => readFileSync(new URL(name, import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const chrome = strip('./chrome.css');
const dock = strip('./dock.css');
const shell = strip('./shell.css');
const theme = readFileSync(new URL('./theme.css', import.meta.url), 'utf8');
const tokens = readFileSync(new URL('./tokens.css', import.meta.url), 'utf8');

// Trailing " {" marks an exact selector match; otherwise a substring match.
const bodyOf = (css, part) => [...css.matchAll(/([^{}]+)\{([^}]*)\}/g)]
  .filter(([, sel]) => (part.endsWith(' {')
    ? sel.split(',').some((one) => one.trim() === part.slice(0, -2))
    : sel.includes(part)))
  .map(([, , body]) => body);

test('theme.css imports chrome and dock after the shell', () => {
  assert.ok(theme.indexOf("'./shell.css'") < theme.indexOf("'./chrome.css'"));
  assert.match(theme, /@import '\.\/dock\.css'/);
});

test('the top bar has no background or border and does not block the globe', () => {
  const [body] = bodyOf(shell, '#shell-topbar {');
  assert.match(body, /background:\s*transparent/);
  assert.doesNotMatch(body, /border-bottom/);
  assert.match(body, /pointer-events:\s*none/);
});

test('the rail floats vertically centred, translucent, not full height', () => {
  const [body] = bodyOf(shell, '#shell-rail {');
  assert.match(body, /top:\s*50%/);
  assert.match(body, /translateY\(-50%\)/);
  assert.match(body, /background:\s*rgba\([^)]*0\.\d+\)/);
  assert.doesNotMatch(body, /bottom:/);
});

test('collapsed panel launchers leave the layout', () => {
  for (const id of ['data-panel', 'cctv-panel', 'scene-panel', 'pp-toggles', 'global-context-panel']) {
    assert.match(chrome, new RegExp(`#${id}\\.collapsed`), id);
  }
});

test('attribution packs to the right so an over-wide line overflows left, never off the right edge', () => {
  const [body] = bodyOf(chrome, '#cesium-credits');
  assert.match(body, /justify-content:\s*flex-end\s*;/);
  assert.match(body, /right:\s*72px\s*!important/);
  const mobile = chrome.slice(chrome.indexOf('@media (max-width: 900px)'));
  const cap = mobile.match(/max-width:\s*calc\(100vw - (\d+)px\)\s*!important/);
  assert.ok(cap && Number(cap[1]) >= 72 + 16, 'narrow cap leaves the right offset plus a margin');
});

test('attribution wins over the legacy bottom-left rules and is never hidden', () => {
  const bodies = bodyOf(chrome, '#cesium-credits');
  assert.ok(bodies.length >= 1);
  for (const body of bodies) {
    assert.doesNotMatch(body, /display:\s*none|visibility:\s*hidden|opacity:\s*0\s*(;|$)/);
  }
  assert.match(bodies[0], /left:\s*auto\s*!important/);
  assert.match(bodies[0], /bottom:\s*\d+(px)?\s*!important/);
});

test('the dock is clear of the status bar and the mic is a round accent button', () => {
  const [dockBody] = bodyOf(dock, 'body.ee-shell #command-dock {');
  assert.match(dockBody, /bottom:\s*calc\(var\(--ee-statusbar-h\) \+ 12px\)/);
  const [mic] = bodyOf(dock, 'body.ee-shell #command-dock #gev-voice-button {');
  assert.match(mic, /border-radius:\s*50%/);
  assert.match(mic, /linear-gradient\(135deg, #c9f8ff, #28caff 45%, #176bff\) border-box/);
});

test('dock voice text is clipped, never display:none', () => {
  assert.doesNotMatch(dock, /display:\s*none/);
});

/** Dock rules minus the mic's own, the one element allowed a glow (owner's neon reference). */
const dockOutsideMic = [...dock.matchAll(/([^{}]+)\{([^}]*)\}/g)]
  .filter(([, sel]) => !sel.includes('#gev-voice-button'))
  .map(([, , body]) => body)
  .join('\n');

test('no glow outside the mic, and every --ee-* token used is defined', () => {
  assert.doesNotMatch(dockOutsideMic + chrome, /text-shadow:\s*0 0|box-shadow:\s*0 0 [1-9]\d*px/);
  for (const name of new Set([...(dock + chrome).matchAll(/var\((--ee-[\w-]+)/g)].map((m) => m[1]))) {
    assert.match(tokens, new RegExp(`${name}:`), name);
  }
});

test('the top bar shows only the search; the legacy HUD readout is hidden outside cockpit', () => {
  assert.match(chrome, /body\.ee-shell #shell-health,\s*body\.ee-shell #shell-clock\s*\{\s*display:\s*none/);
  assert.match(chrome, /body\.ee-shell:not\(\.cockpit-mode\) #intel-hud \.hud-top-left,/);
  assert.match(chrome, /#intel-hud \.hud-top-right,/);
  assert.match(chrome, /#intel-hud \.hud-left-edge\s*\{\s*display:\s*none/);
});

test('DISPLAY and CONTEXT open beside the rail; CAMERA keeps the right edge', () => {
  assert.match(chrome, /#right-context-rail > #pp-toggles:not\(\.collapsed\)/);
  assert.match(chrome, /#right-context-rail > #global-context-panel:not\(\.collapsed\)/);
  assert.doesNotMatch(chrome, /#right-context-rail > #cctv-panel/);
});

test('the status bar has no background and starts at the left edge', () => {
  const [body] = bodyOf(shell, '#shell-statusbar {');
  assert.match(body, /background:\s*transparent/);
  assert.match(body, /inset:\s*auto 0 0 0/);
});

test('left-edge HUD readout is hidden outside cockpit mode', () => {
  assert.match(chrome, /body\.ee-shell:not\(\.cockpit-mode\) #intel-hud \.hud-left-edge/);
});

test('DISPLAY and CONTEXT get a bounded width so they are not clipped at the right edge', () => {
  const [body] = bodyOf(chrome, '#right-context-rail > #pp-toggles:not(.collapsed)');
  assert.match(body, /width:\s*min\(330px, calc\(100vw - var\(--left-stack-x\) - 16px\)\)\s*!important/);
});

test('the dock location pill is clipped (search lives in the top bar), not removed', () => {
  const bodies = bodyOf(dock, 'body.ee-shell #command-dock > #location-bar {');
  assert.ok(bodies.some((body) => /clip-path:\s*inset\(50%\)/.test(body)));
  assert.ok(bodies.every((body) => !/display:\s*none/.test(body)));
});

test('the mic is a dark disc in a gradient ring with a soft neon glow', () => {
  // The style menu and its palette icon moved to the rail (railStyleCss.test.mjs).
  const [mic] = bodyOf(dock, 'body.ee-shell #command-dock #gev-voice-button {');
  assert.match(mic, /linear-gradient\(var\(--gev-mic-fill\), var\(--gev-mic-fill\)\) padding-box/);
  assert.match(mic, /border:\s*2px solid transparent/);
  assert.match(mic, /box-shadow:\s*0 0 10px var\(--gev-mic-glow\)/);
});

test('the dock is compact: small mic and pills', () => {
  const [mic] = bodyOf(dock, 'body.ee-shell #command-dock #gev-voice-button {');
  assert.match(mic, /width:\s*40px/);
  assert.match(dock, /height:\s*28px\s*!important/);
});

test('the dock matches the mockup size: no 60px legacy min-height, pills not stretched', () => {
  const [bar] = bodyOf(dock, 'body.ee-shell #command-dock {');
  assert.match(bar, /min-height:\s*0\s*!important/);
  const pills = bodyOf(dock, 'body.ee-shell #command-dock > #location-bar');
  assert.ok(pills.some((b) => /align-self:\s*center\s*!important/.test(b) && /height:\s*28px\s*!important/.test(b)));
});

test('the mic glyph fits its orbit so it is centred', () => {
  const [img] = bodyOf(dock, 'body.ee-shell #command-dock #gev-voice-button .gev-mic-orbit img {');
  assert.match(img, /width:\s*100%/);
  assert.match(img, /height:\s*100%/);
});

test('pill content is one row at pill height, overriding the legacy 3.75rem collapsed rule', () => {
  const bodies = bodyOf(dock, 'body.ee-shell #command-dock #location-bar.collapsed .location-inner');
  assert.ok(bodies.some((b) => /min-height:\s*0\s*!important/.test(b)
    && /height:\s*28px\s*!important/.test(b)
    && /flex-direction:\s*row\s*!important/.test(b)
    && /align-items:\s*center\s*!important/.test(b)));
});

test('attribution sits left of the corner, fully opaque, unclipped, and the status bar reserves its room', () => {
  const [body] = bodyOf(chrome, '#cesium-credits');
  assert.match(body, /right:\s*(\d+)px\s*!important/);
  assert.ok(Number(body.match(/right:\s*(\d+)px/)[1]) >= 48, 'clear of the corner controls');
  assert.match(body, /opacity:\s*1\s*;/);
  assert.ok(Number(body.match(/max-width:\s*(\d+)px/)[1]) >= 400, 'wide enough for logo + data attribution');
  assert.match(body, /height:\s*var\(--ee-statusbar-h\)/);
  const [bar] = bodyOf(shell, '#shell-statusbar {');
  const reserved = Number(bar.match(/padding:\s*0\s+(\d+)px/)[1]);
  const right = Number(body.match(/right:\s*(\d+)px/)[1]);
  const width = Number(body.match(/max-width:\s*(\d+)px/)[1]);
  assert.ok(reserved >= right + width, 'status text never runs under the attribution');
});

test('the attribution line flows in the box: Cesium absolute-positions .cesium-widget-credits outside a .cesium-viewer', () => {
  // Measured live (1920x1066 and 1366x768): without this rule #cesium-credits was 0px wide at
  // x = viewport - 72px and the absolutely positioned .cesium-widget-credits (left:0, 363px) ran
  // off the right edge, so only "CES" of the logo showed. An absolute child gives the right-anchored
  // box no width, so no right/justify-content rule on the box can pull the line back in.
  const [body] = bodyOf(chrome, 'body.ee-shell #cesium-credits .cesium-widget-credits {');
  assert.ok(body, 'a rule targets the element that actually holds the logo');
  assert.match(body, /position:\s*static\s*;/);
  assert.doesNotMatch(body, /position:\s*(absolute|fixed)/);
});
