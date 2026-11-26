import test from 'node:test';
import assert from 'node:assert/strict';
import { parseDotenv } from './dotenvParse.mjs';

// Test-only fixture values. Parity with Vite's loadEnv is asserted in
// dotenvFiles.test.mjs; this pins the parser's own output.

test('parses dotenv 16 line forms', () => {
  const src = [
    'T_A=test-value-1 # note',
    'export T_B: test-value-2',
    'T_C="a\\nb\\rc" junk',
    'T_D="say \\"hi\\""',
    "T_E='x\\ny'",
    'T_F=`it\'s "q"`',
    'not a key line',
    'T_G=',
  ].join('\r\n');
  assert.deepEqual(parseDotenv(src), {
    T_A: 'test-value-1',
    T_B: 'test-value-2',
    T_C: '"a\nb\rc" junk', // quotes kept, escapes still expanded
    T_D: 'say \\"hi\\"',
    T_E: 'x\\ny',
    T_F: 'it\'s "q"',
    T_G: '',
  });
});

test('accepts a Buffer and is stateless between calls', () => {
  const buf = Buffer.from('T_A="multi\nline"\n');
  assert.deepEqual(parseDotenv(buf), { T_A: 'multi\nline' });
  assert.deepEqual(parseDotenv(buf), { T_A: 'multi\nline' });
});
