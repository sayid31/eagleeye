import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildKeyRemoval, buildKeyUpdate, describeTestResult, fieldLabel, isEditable, keyOwner, keySaveNotice, keySaveOutcome, keyStatus,
  providerRows, providersSummary,
} from './providerKeysView.js';

const openai = { id: 'openai', title: 'OPENAI', envVars: ['OPENAI_API_KEY'], set: true, managed: 'file', tier: 'metered' };
const opensky = { id: 'opensky', title: 'OPENSKY', envVars: ['OPENSKY_CLIENT_ID', 'OPENSKY_CLIENT_SECRET'], set: false, managed: null, tier: 'free' };
const tomtom = { id: 'tomtom', title: 'TOMTOM', envVars: ['TOMTOM_API_KEY'], set: true, managed: 'external', tier: 'free' };
const payload = { keys: [openai, opensky, tomtom], store: 'env-file' };

test('status follows presence and this visit\'s test', () => {
  assert.deepEqual(keyStatus({ set: false }), { id: 'unset', label: 'Not set', tone: 'muted' });
  assert.equal(keyStatus(openai).label, 'Key set');
  assert.equal(keyStatus(openai, 'rejected').id, 'rejected');
  assert.equal(keyStatus({ set: false }, 'rejected').id, 'unset', 'an empty key is never "rejected"');
  assert.equal(keyStatus(openai, 'ok').id, 'set');
  assert.equal(isEditable(openai) && isEditable(opensky), true);
  assert.equal(isEditable(tomtom), false);
});

test('ownership: OpenAI belongs to AI Provider, every other provider to API Keys; the summary counts only the latter', () => {
  assert.deepEqual(providerRows(payload).map((r) => r.id), ['opensky', 'tomtom']);
  assert.deepEqual(providerRows(payload, {}, 'ai-provider').map((r) => r.id), ['openai']);
  assert.equal(keyOwner('openai'), 'ai-provider');
  assert.equal(keyOwner('anything-else'), 'api-keys');
  assert.match(providersSummary(payload), /^1 of 2 providers have a key\./);
});

test('providerRows carry Indonesian name and purpose, status, editability and the last test', () => {
  const rows = providerRows(payload, { openai: { result: 'rejected', at: 1 } }, 'ai-provider').concat(providerRows(payload));
  assert.deepEqual(rows.map((r) => r.id), ['openai', 'opensky', 'tomtom']);
  assert.equal(rows[0].name, 'OpenAI');
  assert.match(rows[0].purpose, /Voice assistant/);
  assert.equal(rows[0].status.id, 'rejected');
  assert.equal(rows[0].lastTest.at, 1);
  assert.equal(rows[1].testable, false);
  assert.ok(rows.every((row) => !('source' in row)), 'rows carry no key source');
  assert.equal(rows[2].editable, false);
  assert.equal(rows[2].testable, true, 'a key set outside the app can still be tested');
  for (const row of rows) assert.doesNotMatch(JSON.stringify({ ...row, key: undefined }), /[A-Z]{3,}_[A-Z_]+_(KEY|SECRET|TOKEN)\b.*=/);
});

test('an unknown provider id falls back to the server title', () => {
  const [row] = providerRows({ keys: [{ id: 'future', title: 'FUTURE', unlocks: 'Something', envVars: ['F'], set: false, tier: 'free' }], store: 'env-file' });
  assert.deepEqual([row.name, row.purpose], ['FUTURE', 'Something']);
});

test('the summary counts keys and names no source', () => {
  assert.equal(providersSummary(payload), '1 of 2 providers have a key.');
});

test('a failed test is worded from its message, never a raw status', () => {
  assert.deepEqual(describeTestResult({ result: 'error', message: 'Could not reach the server.' }, 'tomtom'), {
    result: 'error', label: 'Test failed', text: 'Could not reach the server.', tone: 'destructive',
  });
});

test('buildKeyUpdate trims, requires every variable, rejects spaces and keys errors by variable', () => {
  assert.deepEqual(buildKeyUpdate(openai, { OPENAI_API_KEY: '  abc123  ' }), { ok: true, updates: { OPENAI_API_KEY: 'abc123' } });
  assert.match(buildKeyUpdate(openai, {}).errors.OPENAI_API_KEY, /API key is required/);
  const partial = buildKeyUpdate(opensky, { OPENSKY_CLIENT_ID: 'id' });
  assert.deepEqual(Object.keys(partial.errors), ['OPENSKY_CLIENT_SECRET']);
  assert.match(partial.errors.OPENSKY_CLIENT_SECRET, /Fill in every field/);
  assert.match(buildKeyUpdate(openai, { OPENAI_API_KEY: 'a b' }).errors.OPENAI_API_KEY, /cannot contain spaces/);
  assert.deepEqual(buildKeyRemoval(opensky), { OPENSKY_CLIENT_ID: null, OPENSKY_CLIENT_SECRET: null });
});

test('field labels: a single variable is "API key", parts use their own names', () => {
  assert.equal(fieldLabel(openai, 'OPENAI_API_KEY'), 'API key');
  assert.equal(fieldLabel(opensky, 'OPENSKY_CLIENT_ID'), 'Client ID');
  assert.equal(fieldLabel({ envVars: ['A', 'B'] }, 'A'), 'A');
});

test('test results read as words with a tone; the AIS hint only joins "tidak terhubung"', () => {
  assert.deepEqual(['ok', 'rejected', 'unreachable', 'untestable', 'not_set', 'weird'].map((r) => describeTestResult({ result: r }, 'x').tone),
    ['success', 'destructive', 'warning', 'muted', 'muted', 'muted']);
  assert.match(describeTestResult({ result: 'unreachable' }, 'aisstream').text, /Vessels layer/);
  assert.doesNotMatch(describeTestResult({ result: 'unreachable' }, 'openai').text, /Vessels layer/);
  assert.equal(describeTestResult({ result: 'weird' }, 'x').label, 'Unknown');
  assert.doesNotMatch(describeTestResult({ result: 'rejected', httpStatus: 401, message: 'HTTP 401' }, 'x').text, /401/, 'no raw status');
});

test('save outcome: restarting unless the server says restarting false (standalone soft restart)', () => {
  assert.equal(keySaveOutcome({ restarting: true }), 'restarting');
  assert.equal(keySaveOutcome({}), 'restarting', 'a reply without the flag (older server) still means a restart');
  assert.equal(keySaveOutcome({ restarting: false }), 'applied');
});

test('save notice: a restart keeps controls busy, applied keys leave them on, nothing before a save', () => {
  const restarting = keySaveNotice('restarting');
  assert.equal(restarting.title, 'Server is restarting');
  assert.equal(restarting.busy, true);
  const applied = keySaveNotice('applied');
  assert.equal(applied.id, 'applied');
  assert.equal(applied.title, 'Keys applied');
  assert.equal(applied.busy, false);
  assert.match(applied.description, /without a restart/);
  assert.equal(keySaveNotice(null), null);
  assert.equal(keySaveNotice('other'), null);
});
