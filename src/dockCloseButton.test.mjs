import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const rail = readFileSync(new URL('./theme/railStyle.css', import.meta.url), 'utf8');
const tokens = readFileSync(new URL('./theme/tokens.css', import.meta.url), 'utf8');
const token = (name) => tokens.match(new RegExp(`--${name}:\\s*(#[0-9a-f]{6})`, 'i'))[1];
const SEL = 'body.ee-shell #shell-rail #control-panel .dock-close-btn';
const rule = (selector) => rail.match(new RegExp(`${selector.replace(/[.#:()]/g, '\\$&')}\\s*\\{([^}]*)\\}`))?.[1] ?? '';

const lum = (hex) => {
  const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
};
const contrast = (a, b) => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

test('the Visual panel close button names the primary text token, not the dark button default', () => {
  assert.match(rule(SEL), /color:\s*var\(--ee-text\)/);
});

test('its glyph reaches 4.5:1 against the panel surface, also on hover', () => {
  assert.ok(contrast(token('ee-text'), token('ee-surface')) >= 4.5);
  assert.ok(contrast(token('ee-text'), token('ee-surface-2')) >= 4.5);
});

test('it has a persistent border, a 28-32px target, a hover fill and a focus ring', () => {
  const base = rule(SEL);
  assert.match(base, /border:\s*1px solid var\(--ee-border-strong\)/);
  const size = Number(base.match(/width:\s*(\d+)px/)[1]);
  assert.ok(size >= 28 && size <= 32);
  assert.match(rule(`${SEL}:hover`), /background:\s*var\(--ee-surface-2\)/);
  assert.match(rule(`${SEL}:focus-visible`), /outline:\s*2px solid var\(--ee-accent\)/);
});

test('the glyph is not dimmed by opacity', () => {
  assert.doesNotMatch(rail, /dock-close-btn \.material-symbols-outlined\s*\{[^}]*opacity/);
});
