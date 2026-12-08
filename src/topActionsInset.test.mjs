import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { TOP_ACTIONS_COUNT_VAR, syncTopActionsCount, watchTopActionsCount } from './topActionsInset.js';

const css = readFileSync(new URL('../style.css', import.meta.url), 'utf8');
const shellCss = readFileSync(new URL('./theme/shell.css', import.meta.url), 'utf8');
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const accountChrome = readFileSync(new URL('./auth/accountChrome.js', import.meta.url), 'utf8');

/** A fake nav whose button count the test controls. */
function fakeNav(buttons) {
  const nav = { buttons, querySelectorAll: () => ({ length: nav.buttons }) };
  return nav;
}

/** A fake root element recording the custom properties written to it. */
function fakeRoot() {
  const root = { written: [], style: { setProperty: (name, value) => root.written.push([name, value]) } };
  return root;
}

const pillRight = () => css.match(/\.globe-angle-seg \{([^}]*)\}/)[1].match(/right:\s*([^;]+);/)[1];
const countOrDefault = `var(${TOP_ACTIONS_COUNT_VAR}, 3)`;

test('the pill is placed from the nav button count, not from a fixed offset', () => {
  assert.doesNotMatch(pillRight(), /^\d+px$/, 'a fixed pixel offset would sit under extra buttons');
  assert.ok(pillRight().includes(countOrDefault));
});

test('for 3 to 6 buttons the pill ends left of the nav (inset + width) with a 10 px gap', () => {
  const expression = pillRight().match(/^calc\((.+)\)$/)[1];
  const navInset = Number(shellCss.match(/body\.ee-shell #top-center-actions \{[^}]*right:\s*(\d+)px/)[1]);
  const buttonSize = Number(css.match(/#top-center-actions button \{[^}]*width:\s*(\d+)px/)[1]);
  const gap = Number(css.match(/#top-center-actions \{[^}]*gap:\s*(\d+)px/)[1]);
  // Evaluate the calc() the way the browser does, for a given count.
  const evaluate = (count) => Function(`return ${expression.replaceAll(countOrDefault, String(count)).replaceAll('px', '')}`)();
  for (let n = 3; n <= 6; n += 1) {
    const navWidth = n * buttonSize + (n - 1) * gap;
    assert.equal(evaluate(n), navInset + navWidth + 10, `${n} buttons`);
  }
  assert.equal(evaluate(3), 150, 'the default look is unchanged');
});

test('the markup holds the three default buttons, matching the CSS default of 3', () => {
  const nav = html.match(/<nav id="top-center-actions"[\s\S]*?<\/nav>/)[0];
  assert.equal((nav.match(/<button/g) || []).length, 3);
});

test('syncTopActionsCount writes the current button count', () => {
  const root = fakeRoot();
  assert.equal(syncTopActionsCount(fakeNav(5), root), 5);
  assert.deepEqual(root.written, [[TOP_ACTIONS_COUNT_VAR, '5']]);
});

test('watchTopActionsCount follows buttons added later and stops on request', () => {
  const root = fakeRoot();
  const nav = fakeNav(3);
  let notify;
  let observed = null;
  let disconnected = false;
  class FakeObserver {
    constructor(callback) { notify = callback; }
    observe(target, options) { observed = { target, options }; }
    disconnect() { disconnected = true; }
  }
  const stop = watchTopActionsCount(nav, root, FakeObserver);
  assert.deepEqual(root.written, [[TOP_ACTIONS_COUNT_VAR, '3']]);
  assert.deepEqual(observed, { target: nav, options: { childList: true } });
  nav.buttons = 5;
  notify();
  assert.deepEqual(root.written.at(-1), [TOP_ACTIONS_COUNT_VAR, '5']);
  stop();
  assert.equal(disconnected, true);
});

test('without a MutationObserver the first sync still happens', () => {
  const root = fakeRoot();
  const stop = watchTopActionsCount(fakeNav(4), root, undefined);
  assert.deepEqual(root.written, [[TOP_ACTIONS_COUNT_VAR, '4']]);
  assert.equal(typeof stop, 'function');
});

test('the account chrome watches the nav before it appends the Admin and Sign out buttons', () => {
  const mount = accountChrome.slice(accountChrome.indexOf('export function mountAccountChrome'));
  const watchAt = mount.indexOf('watchTopActionsCount(nav, doc.documentElement');
  assert.ok(watchAt > 0, 'mountAccountChrome must watch the nav');
  assert.ok(watchAt < mount.indexOf('nav.append('), 'the watch starts before the first append');
});
