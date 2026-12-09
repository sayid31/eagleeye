import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../style.css', import.meta.url), 'utf8');
const rootVar = (name) => css.match(new RegExp(`--${name}:\\s*([^;]+);`))[1].trim();

function parse(c) {
  const hex = c.match(/^#([0-9a-f]{6})$/i);
  if (hex) return [0, 2, 4].map((i) => parseInt(hex[1].slice(i, i + 2), 16)).concat(1);
  const m = c.match(/rgba?\(([^)]+)\)/)[1].split(',').map(Number);
  return [m[0], m[1], m[2], m[3] ?? 1];
}
const lum = ([r, g, b]) => {
  const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
};
const over = (fg, bg) => fg.slice(0, 3).map((v, i) => v * fg[3] + bg[i] * (1 - fg[3]));
function contrast(fg, bg) {
  const [a, b] = [lum(fg.slice(0, 3)), lum(bg)].sort((x, y) => y - x);
  return (a + 0.05) / (b + 0.05);
}
const ruleColor = (selector) => {
  const esc = selector.replace(/\./g, '\\.');
  const m = css.match(new RegExp(`(?:^|\\n)${esc}\\s*\\{[^}]*?\\n\\s*color:\\s*var\\(--([a-z-]+)\\)`));
  return m && m[1];
};

test('.pp-icon sets an explicit text-token colour (buttons do not inherit one)', () => {
  assert.equal(ruleColor('.pp-icon'), 'text-primary');
  assert.equal(ruleColor('.pp-toggle-btn.active .pp-icon'), 'accent');
});

test('section icons reach 3:1 against the dark card in collapsed and active states', () => {
  // Card = glass over a black map; active additionally paints accent-dim.
  const card = over(parse(rootVar('glass-bg')), [0, 0, 0]);
  const active = over(parse(rootVar('accent-dim')), card);
  assert.ok(contrast(parse(rootVar('text-primary')), card) >= 3, 'text on card');
  assert.ok(contrast(parse(rootVar('accent')), active) >= 3, 'accent on active card');
});
