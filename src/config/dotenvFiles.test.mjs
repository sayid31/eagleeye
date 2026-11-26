import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { loadEnv } from 'vite';
import { dotenvFilesForMode, loadDotenvFiles } from './dotenvFiles.mjs';

// All values below are test-only fixtures, never real credentials.

/** Creates a temp dir holding the given dotenv files; returns its path. */
function fixtureDir(t, files) {
  const dir = mkdtempSync(path.join(tmpdir(), 'gev-dotenv-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const [name, content] of Object.entries(files)) writeFileSync(path.join(dir, name), content);
  return dir;
}

/** Applies process.env overrides (undefined deletes) for one test, restoring after. */
function withShellEnv(t, overrides) {
  const saved = Object.fromEntries(Object.keys(overrides).map((key) => [key, process.env[key]]));
  const apply = (values) => {
    for (const [key, value] of Object.entries(values)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  };
  apply(overrides);
  t.after(() => apply(saved));
}

/**
 * Asserts two env objects are equal while reporting only KEY NAMES. With
 * prefix '' both contain the real shell env, which may hold secrets; a plain
 * deepEqual would print every value on failure.
 */
function assertSameEnv(actual, expected, label) {
  const keys = new Set([...Object.keys(actual), ...Object.keys(expected)]);
  const differing = [...keys].filter((key) => !(key in actual) || !(key in expected) || actual[key] !== expected[key]);
  assert.deepEqual(differing, [], `${label}: keys that differ (values withheld)`);
}

/** Asserts parity with Vite for the full ('') and filtered prefixes. */
function assertParity(mode, dir) {
  assertSameEnv(loadDotenvFiles(mode, dir, ''), loadEnv(mode, dir, ''), "prefix ''");
  // Fixture keys only (T_*), so a full diff is safe to print here.
  for (const prefix of ['T_', ['T_A', 'T_B']]) {
    assert.deepEqual(loadDotenvFiles(mode, dir, prefix), loadEnv(mode, dir, prefix), `prefix ${JSON.stringify(prefix)}`);
  }
}

test('quotes, inline comments, empty values, export and multiline match Vite', (t) => {
  const dir = fixtureDir(t, {
    '.env': [
      '# a full-line comment',
      'T_PLAIN=test-value-1',
      'T_DQ="test value 2"',
      "T_SQ='test value 3'",
      'T_BT=`test value 4`',
      'T_INLINE=test-value-5 # trailing note',
      'T_HASH_DQ="test#value#6"',
      'T_HASH_GLUED=test#value',
      'T_DQ_COMMENT="a # b" # c',
      'T_EMPTY=',
      'T_EMPTY_DQ=""',
      'T_EMPTY_DQ_COMMENT="" # c',
      'export T_EXPORTED=test-value-7',
      'export   T_EXPORTED_SPACES=test-value-8',
      '  T_PADDED  =  test value 9  ',
      'T_MULTI_DQ="line1',
      'line2"',
      "T_MULTI_SQ='line1",
      "line2'",
      'T_ESC_N_DQ="a\\nb"',
      "T_ESC_N_SQ='a\\nb'",
      'T_EQUALS=a=b=c',
      'T_DUP=first',
      'T_DUP=second',
      'T_DOT.KEY=x',
      'T_DASH-KEY=y',
      'not a key line',
      'T_LAST=no-trailing-newline',
    ].join('\n'),
  });
  assertParity('development', dir);
  const env = loadDotenvFiles('development', dir, 'T_');
  assert.equal(env.T_MULTI_DQ, 'line1\nline2');
  assert.equal(env.T_INLINE, 'test-value-5');
  assert.equal(env.T_EMPTY, '');
  assert.equal(env.T_DUP, 'second');
});

test('CRLF line endings match Vite, inside multiline values too', (t) => {
  const dir = fixtureDir(t, {
    '.env': 'T_A=test-value-1\r\nT_B="x y"\r\nT_C="line1\r\nline2"\r\nT_D=last # c\r\n',
  });
  assertParity('production', dir);
  assert.equal(loadDotenvFiles('production', dir, 'T_').T_C, 'line1\nline2');
});

test('a UTF-8 byte-order mark does not change the first key', (t) => {
  const dir = fixtureDir(t, { '.env': '﻿T_A=test-value-1\nT_B=test-value-2\n' });
  assertParity('production', dir);
});

test('mode files and .local overrides load in Vite order, later files winning', (t) => {
  const dir = fixtureDir(t, {
    '.env': 'T_A=base\nT_B=base\nT_C=base\nT_D=base\n',
    '.env.local': 'T_B=local\nT_C=local\nT_D=local\n',
    '.env.staging': 'T_C=mode\nT_D=mode\n',
    '.env.staging.local': 'T_D=mode-local\n',
    '.env.production': 'T_A=other-mode\n',
  });
  assertParity('staging', dir);
  assert.deepEqual(loadDotenvFiles('staging', dir, 'T_'), { T_A: 'base', T_B: 'local', T_C: 'mode', T_D: 'mode-local' });
});

test('test mode still reads .env.local, as Vite 6.4.3 does', (t) => {
  const dir = fixtureDir(t, { '.env': 'T_A=base\n', '.env.local': 'T_A=local\n', '.env.test': 'T_B=test\n' });
  assertParity('test', dir);
  assert.equal(loadDotenvFiles('test', dir, 'T_').T_A, 'local');
});

test('missing dir, missing files and a directory named .env are skipped', (t) => {
  const dir = fixtureDir(t, { '.env.local': 'T_A=local\n' });
  mkdirSync(path.join(dir, '.env'));
  assertParity('development', dir);
  assertParity('development', path.join(dir, 'does-not-exist'));
  assert.deepEqual(loadDotenvFiles('development', path.join(dir, 'does-not-exist'), 'T_'), {});
});

test('process.env overlays file values: existing shell values win, empty ones too', (t) => {
  withShellEnv(t, { T_SHELL: 'test-shell-1', T_SHELL_EMPTY: '', T_SHELL_ONLY: 'test-shell-2' });
  const dir = fixtureDir(t, { '.env': 'T_SHELL=test-file-1\nT_SHELL_EMPTY=test-file-2\nT_FILE=test-file-3\n' });
  assertParity('development', dir);
  assert.deepEqual(loadDotenvFiles('development', dir, 'T_'), {
    T_SHELL: 'test-shell-1', T_SHELL_EMPTY: '', T_SHELL_ONLY: 'test-shell-2', T_FILE: 'test-file-3',
  });
  assert.ok('PATH' in loadDotenvFiles('development', dir), "prefix '' keeps every shell key");
});

test('${VAR} expansion matches Vite (dotenv-expand as Vite patches it)', (t) => {
  withShellEnv(t, { T_SHELL_REF: 'test-shell-ref', T_SHELL_EMPTY: '', T_SHADOWED: 'test-shell-wins' });
  const dir = fixtureDir(t, {
    '.env': [
      'T_BASE=test-base',
      'T_BRACED=${T_BASE}/x',
      'T_UNBRACED=$T_BASE/y',
      'T_FORWARD=${T_LATER}',
      'T_LATER=test-later',
      'T_CHAIN=${T_BRACED}-chain',
      'T_SHELL=${T_SHELL_REF}',
      'T_SHELL_EMPTY_REF=${T_SHELL_EMPTY:-fallback}',
      'T_SHELL_EMPTY_DASH=${T_SHELL_EMPTY-fallback}',
      'T_SHADOWED=${T_BASE}',
      'T_DEFAULT=${T_MISSING:-test-default}',
      'T_DEFAULT_DASH=${T_MISSING-test-default}',
      'T_ALT=${T_BASE:+test-alt}',
      'T_ALT_MISSING=${T_MISSING:+test-alt}',
      'T_ALT_PLUS=${T_BASE+test-alt}',
      'T_MISSING_REF=a${T_MISSING}b',
      'T_ESCAPED=\\$T_BASE',
      'T_ESCAPED_BRACED=\\${T_BASE}',
      'T_SELF=${T_SELF}',
      'T_LOOP_A=${T_LOOP_B}',
      'T_LOOP_B=${T_LOOP_A}',
      "T_SQ_EXPANDS='${T_BASE}'",
      'T_DQ_EXPANDS="${T_BASE} q"',
      'T_NULL_SPLIT=${T_BASEnullX}',
      'T_CROSS_FILE=${T_MODE_ONLY}',
    ].join('\n'),
    '.env.development': 'T_MODE_ONLY=test-mode\nT_FROM_BASE=${T_BASE}-mode\n',
  });
  assertParity('development', dir);
  const env = loadDotenvFiles('development', dir, 'T_');
  assert.equal(env.T_BRACED, 'test-base/x');
  assert.equal(env.T_SHELL, 'test-shell-ref');
  assert.equal(env.T_SHADOWED, 'test-shell-wins');
  assert.equal(env.T_DEFAULT, 'test-default');
  assert.equal(env.T_ESCAPED, '$T_BASE');
  assert.equal(env.T_CROSS_FILE, 'test-mode');
});

test('mode "local" is rejected like Vite', (t) => {
  const dir = fixtureDir(t, {});
  assert.throws(() => loadEnv('local', dir, ''), /"local" cannot be used as a mode name/);
  assert.throws(() => loadDotenvFiles('local', dir), /"local" cannot be used as a mode name/);
});

test('file order is .env, .env.local, .env.<mode>, .env.<mode>.local', () => {
  assert.deepEqual(dotenvFilesForMode('staging', '/checkout'), [
    path.join('/checkout', '.env'), path.join('/checkout', '.env.local'),
    path.join('/checkout', '.env.staging'), path.join('/checkout', '.env.staging.local'),
  ]);
});

test('DIFFERENCE: the default prefix is "" (every key), not Vite\'s "VITE_"', (t) => {
  const dir = fixtureDir(t, { '.env': 'T_A=test-value-1\nVITE_T_B=test-value-2\n' });
  assertSameEnv(loadDotenvFiles('development', dir), loadEnv('development', dir, ''), 'default prefix');
  assert.equal(loadDotenvFiles('development', dir).T_A, 'test-value-1');
  assert.equal('T_A' in loadEnv('development', dir), false, "Vite's default keeps VITE_* only");
});

test('DIFFERENCE: NODE_ENV/BROWSER reach the output without writing process.env', (t) => {
  withShellEnv(t, { VITE_USER_NODE_ENV: undefined, BROWSER: undefined, BROWSER_ARGS: undefined });
  const dir = fixtureDir(t, {
    '.env': 'NODE_ENV=test-node-env\nBROWSER=test-browser\nBROWSER_ARGS=test-args\nT_B=${BROWSER}-x\n',
  });
  const ours = loadDotenvFiles('development', dir);
  assert.equal(process.env.VITE_USER_NODE_ENV, undefined, 'ours leaves process.env alone');
  assert.equal(process.env.BROWSER, undefined);
  const vite = loadEnv('development', dir, '');
  assert.equal(process.env.VITE_USER_NODE_ENV, 'test-node-env', 'Vite writes it (restored after the test)');
  assert.equal(process.env.BROWSER, 'test-browser');
  assertSameEnv(ours, vite, 'the returned env is still identical');
  assert.equal(ours.VITE_USER_NODE_ENV, 'test-node-env');
});

// Lines where `node:util.parseEnv` (the previous parser) differed from dotenv
// 16, on Node, on Bun or on both, plus other dotenv-specific forms. Each one
// must now give Vite's exact value on every runtime; `vite` pins that value so
// a Vite/dotenv upgrade that changes it fails loudly here too.
const PARSE_PARITY = [
  { name: 'text after a closing quote', src: 'T_A="abc" junk\n', vite: '"abc" junk' },
  { name: 'colon separator', src: 'T_A: test-value-1\n', vite: 'test-value-1' },
  { name: 'escaped inner double quote', src: 'T_A="say \\"hi\\""\n', vite: 'say \\"hi\\"' },
  { name: '\\r escape in double quotes', src: 'T_A="a\\rb"\n', vite: 'a\rb' },
  { name: '\\r and \\n stay literal in single quotes', src: "T_A='a\\rb\\nc'\n", vite: 'a\\rb\\nc' },
  { name: 'escaped newline stays literal in backticks', src: 'T_A=`a\\nb`\n', vite: 'a\\nb' },
  { name: 'backticks may hold both quote kinds', src: 'T_A=`it\'s "x"`\n', vite: 'it\'s "x"' },
  { name: '# inside single quotes and backticks', src: "T_A='a # b'\nT_B=`c # d` # e\n", vite: 'a # b' },
  { name: 'double-escaped \\\\n in double quotes', src: 'T_A="a\\\\nb"\n', vite: 'a\\\nb' },
  { name: 'unterminated double quote', src: 'T_A="abc\nT_B=test-value-2\n', vite: '"abc' },
  { name: 'empty value swallows a quoted next line', src: "T_A=\n'test-value-1'\n", vite: 'test-value-1' },
  { name: 'whitespace inside quotes kept, outside trimmed', src: 'T_A=  "  pad  "  \n', vite: '  pad  ' },
  { name: 'export with a tab and a colon', src: 'export\tT_A: test-value-1\n', vite: 'test-value-1' },
  { name: 'CRLF and lone CR line endings', src: 'T_B=test-value-2\rT_A="x\r\ny"\r\n', vite: 'x\ny' },
  { name: 'BOM before an exported key', src: '﻿export T_A=test-value-1\n', vite: 'test-value-1' },
  { name: 'empty double quotes after a colon', src: 'T_A: ""\n', vite: '' },
];

for (const fixture of PARSE_PARITY) {
  test(`parses like Vite on ${process.versions.bun ? 'bun' : 'node'}: ${fixture.name}`, (t) => {
    const dir = fixtureDir(t, { '.env': fixture.src });
    assert.equal(loadEnv('production', dir, 'T_').T_A, fixture.vite, 'Vite still parses this fixture this way');
    assertParity('production', dir);
  });
}
