import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createActionLog, getActionLog, recordServerAction, resolveActionLogMode, maxActionLogBytes, actionRetentionDays } from './actionLogStore.mjs';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'gev-action-log-'));
const EVENT = { feature: 'ui', action: 'globe_reset', outcome: 'ok' };
const noTimer = () => {};

test('record buffers, flushNow appends JSON lines with file mode 0600, and a reload sees them', async () => {
  const dir = tmp();
  const filePath = path.join(dir, 'sub', 'action-log.jsonl');
  const log = createActionLog({ filePath, setTimer: noTimer, env: {} });
  assert.equal(log.record(EVENT, { actor: 'u1', role: 'user' }), true);
  assert.equal(log.record({ ...EVENT, feature: 'nope' }), false);
  assert.equal(fs.existsSync(filePath), false, 'nothing is written before the flush');
  await log.flushNow();
  const lines = fs.readFileSync(filePath, 'utf8').trim().split('\n');
  assert.equal(lines.length, 1);
  assert.equal(JSON.parse(lines[0]).actor, 'u1');
  assert.equal(fs.statSync(filePath).mode & 0o777, 0o600);
  const again = createActionLog({ filePath, setTimer: noTimer, env: {} });
  assert.equal(again.size(), 1);
  assert.equal(again.query({}).entries[0].action, 'globe_reset');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('the flush is scheduled once per burst', async () => {
  const dir = tmp();
  const timers = [];
  const log = createActionLog({ filePath: path.join(dir, 'a.jsonl'), setTimer: (fn, ms) => timers.push([fn, ms]), env: {} });
  for (let i = 0; i < 5; i += 1) log.record(EVENT);
  assert.equal(timers.length, 1);
  assert.equal(timers[0][1], 1000);
  timers[0][0]();
  await log.flushNow();
  assert.equal(fs.readFileSync(path.join(dir, 'a.jsonl'), 'utf8').trim().split('\n').length, 5);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('the file rotates to .1 at the size cap and a reload reads both files', async () => {
  const dir = tmp();
  const filePath = path.join(dir, 'a.jsonl');
  const env = { GEV_ACTION_LOG_MAX_MB: '0.0005' }; // ~524 bytes
  const log = createActionLog({ filePath, setTimer: noTimer, env });
  for (let i = 0; i < 6; i += 1) log.record(EVENT);
  await log.flushNow();
  assert.equal(fs.existsSync(`${filePath}.1`), true);
  assert.equal(fs.existsSync(filePath), false, 'a fresh file starts after the rotation');
  log.record(EVENT);
  await log.flushNow();
  assert.equal(fs.readFileSync(filePath, 'utf8').trim().split('\n').length, 1);
  assert.equal(createActionLog({ filePath, setTimer: noTimer, env }).size(), 7);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('retention is applied on load; junk lines are skipped', () => {
  const dir = tmp();
  const filePath = path.join(dir, 'a.jsonl');
  const now = Date.UTC(2026, 10, 27);
  const row = (id, at) => JSON.stringify({ id, at, feature: 'ui', action: 'x', outcome: 'ok', origin: 'user', args: {}, result: {} });
  fs.writeFileSync(filePath, [row('old', now - 20 * 86_400_000), 'not json', row('fresh', now - 1000)].join('\n'));
  const log = createActionLog({ filePath, setTimer: noTimer, now: () => now, env: {} });
  assert.deepEqual(log.query({}).entries.map((e) => e.id), ['fresh']);
  assert.equal(createActionLog({ filePath, setTimer: noTimer, now: () => now, env: { GEV_ACTION_LOG_RETENTION_DAYS: '30' } }).size(), 2);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('the ring keeps only the newest records', () => {
  const log = createActionLog({ persist: false, ringSize: 3 });
  for (let i = 0; i < 20; i += 1) log.record({ ...EVENT, id: `e${i}` });
  const ids = log.query({ limit: 200 }).entries.map((e) => e.id);
  assert.ok(ids.length <= 4 && ids[0] === 'e19', ids.join());
});

test('a write failure warns once, never throws, and keeps the record in memory', async () => {
  const dir = tmp();
  const blocker = path.join(dir, 'file');
  fs.writeFileSync(blocker, 'x'); // a FILE where the directory should be → mkdir fails
  const warnings = [];
  const original = console.warn;
  console.warn = (m) => warnings.push(String(m));
  try {
    const log = createActionLog({ filePath: path.join(blocker, 'a.jsonl'), setTimer: noTimer, env: {} });
    log.record(EVENT);
    await log.flushNow();
    log.record(EVENT);
    await log.flushNow();
    assert.equal(log.size(), 2);
    assert.equal(log.stats().writeFailing, true);
  } finally { console.warn = original; }
  assert.equal(warnings.filter((w) => w.includes('[action-log] write failed')).length, 1);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('disabled and memory-only stores never touch the disk', async () => {
  const dir = tmp();
  const filePath = path.join(dir, 'a.jsonl');
  const off = createActionLog({ filePath, enabled: false, setTimer: noTimer });
  assert.equal(off.record(EVENT), false);
  const memory = createActionLog({ filePath, persist: false, setTimer: noTimer });
  assert.equal(memory.record(EVENT), true);
  await memory.flushNow();
  assert.equal(fs.existsSync(filePath), false);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('modes and limits come from the env; NODE_TEST_CONTEXT means memory-only', () => {
  assert.equal(resolveActionLogMode({ GEV_ACTION_LOG: 'off' }), 'off');
  assert.equal(resolveActionLogMode({ NODE_TEST_CONTEXT: 'child-v8' }), 'memory');
  assert.equal(resolveActionLogMode({}), 'file');
  assert.equal(maxActionLogBytes({}), 10 * 1024 * 1024);
  assert.equal(maxActionLogBytes({ GEV_ACTION_LOG_MAX_MB: 'junk' }), 10 * 1024 * 1024);
  assert.equal(actionRetentionDays({}), 14);
  assert.equal(actionRetentionDays({ GEV_ACTION_LOG_RETENTION_DAYS: '3' }), 3);
});

test('the process-wide store is memory-only under the test runner and recordServerAction never throws', () => {
  const log = getActionLog();
  assert.equal(log.stats().persist, false);
  assert.equal(getActionLog(), log);
  assert.equal(recordServerAction({ feature: 'auth', action: 'sign_out', outcome: 'ok' }, { actor: 'u9' }), true);
  assert.equal(recordServerAction(null), false);
  assert.equal(log.query({ actor: 'u9' }).total, 1);
});
