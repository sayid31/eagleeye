import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createAdminAuditLog, defaultAdminAuditPath, sanitizeAuditEntry } from './adminAuditLog.mjs';

const AT = new Date('2026-11-06T10:00:00Z');
const tmpFile = () => path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'gev-audit-')), 'nested', 'a.jsonl');

test('sanitizeAuditEntry keeps only allowlisted code fields and env var names', () => {
  const entry = sanitizeAuditEntry({
    event: 'keys.changed', source: 'admin', saved: ['OPENAI_API_KEY', 'sk-test-value', 'lower_case'],
    removed: [], email: 'owner@example.com', value: 'sk-test-value', httpStatus: 401, provider: 'has space',
  }, AT);
  assert.deepEqual(entry, { at: '2026-11-06T10:00:00.000Z', event: 'keys.changed', source: 'admin', httpStatus: 401, saved: ['OPENAI_API_KEY'] });
  assert.equal(sanitizeAuditEntry({ source: 'admin' }, AT), null);
  assert.equal(sanitizeAuditEntry({ event: 'not a code!' }, AT), null);
});

test('record appends JSONL 0600 and list returns newest first', () => {
  const log = createAdminAuditLog({ filePath: tmpFile(), now: () => AT });
  assert.deepEqual(log.list(), []);
  assert.equal(log.record({ event: 'keys.tested', provider: 'openai', result: 'ok' }), true);
  assert.equal(log.record({ event: 'keys.changed', saved: ['FIRMS_MAP_KEY'] }), true);
  assert.equal(log.record({ nothing: true }), false);
  assert.deepEqual(log.list().map((e) => e.event), ['keys.changed', 'keys.tested']);
  assert.equal(fs.statSync(log.filePath).mode & 0o777, 0o600);
});

test('the file is trimmed to the newest lines once it doubles the cap', () => {
  const log = createAdminAuditLog({ filePath: tmpFile(), now: () => AT, maxLines: 3 });
  for (let i = 0; i < 7; i += 1) log.record({ event: `e.${i}` });
  assert.deepEqual(log.list().map((e) => e.event), ['e.6', 'e.5', 'e.4']);
});

test('a write failure is reported, not thrown', () => {
  const failing = { ...fs, appendFileSync: () => { throw Object.assign(new Error('nope'), { code: 'EACCES' }); } };
  const warned = [];
  const warn = console.warn;
  console.warn = (m) => warned.push(m);
  try {
    const log = createAdminAuditLog({ filePath: tmpFile(), fileSystem: failing, now: () => AT });
    assert.equal(log.record({ event: 'keys.changed' }), false);
  } finally { console.warn = warn; }
  assert.deepEqual(warned, ['[admin-audit] could not record keys.changed: EACCES']);
});

test('sections keep only short codes; list pages and filters by prefix', () => {
  const log = createAdminAuditLog({ filePath: tmpFile(), now: () => AT });
  assert.deepEqual(sanitizeAuditEntry({ event: 'voice_settings.saved', sections: ['limits', 'has space', 5] }, AT).sections, ['limits']);
  log.record({ event: 'keys.changed' });
  log.record({ event: 'admin.login' });
  log.record({ event: 'keys.tested' });
  assert.deepEqual(log.list({ prefix: 'keys.' }).map((e) => e.event), ['keys.tested', 'keys.changed']);
  assert.deepEqual(log.list({ limit: 1, offset: 1 }).map((e) => e.event), ['admin.login']);
  assert.equal(log.list(2).length, 2);
});

test('actor keeps a user id and drops anything email-shaped or non-string', () => {
  assert.equal(sanitizeAuditEntry({ event: 'keys.changed', actor: 'm7C6rtngz4HYr5cReIL43jrtBBntanqo' }, AT).actor, 'm7C6rtngz4HYr5cReIL43jrtBBntanqo');
  assert.equal(sanitizeAuditEntry({ event: 'keys.changed', actor: 'owner@example.com' }, AT).actor, undefined);
  assert.equal(sanitizeAuditEntry({ event: 'keys.changed', actor: 42 }, AT).actor, undefined);
});

/** Run `fn(dir)` with cwd set to a fresh temp dir; restore cwd and remove the dir after. */
function inTempCwd(fn) {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'gev-cwd-')));
  const previous = process.cwd();
  try {
    process.chdir(dir);
    return fn(dir);
  } finally {
    process.chdir(previous);
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

test('default path follows the cwd at creation time, not the module location', () => {
  const repoDefault = defaultAdminAuditPath();
  assert.equal(repoDefault, path.join(process.cwd(), '.gev-cache', 'admin-audit.jsonl'));
  inTempCwd((dir) => {
    const expected = path.join(dir, '.gev-cache', 'admin-audit.jsonl');
    assert.equal(defaultAdminAuditPath(), expected);
    const log = createAdminAuditLog({ now: () => AT });
    assert.equal(log.filePath, expected);
    log.record({ event: 'keys.changed', source: 'admin' });
    assert.equal(fs.statSync(expected).mode & 0o777, 0o600);
    assert.deepEqual(log.list().map((e) => e.event), ['keys.changed']);
  });
  assert.equal(defaultAdminAuditPath(), repoDefault);
});
