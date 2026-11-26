import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createVoiceUsageStore, defaultVoiceUsagePath } from './voiceUsageStore.mjs';

const AT = new Date(2026, 10, 6, 10); // test-only, local time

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

test('record persists today\'s usage 0600 and read returns it', () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'gev-vu-')), 'nested', 'u.json');
  const store = createVoiceUsageStore({ filePath: file, now: () => AT });
  store.record({ seconds: 30, extrasUsd: 0.01 });
  store.record({ seconds: 15, extrasUsd: 0 });
  assert.equal(fs.statSync(file).mode & 0o777, 0o600);
  const day = store.read().days[store.today()];
  assert.equal(day.seconds, 45);
  assert.equal(day.sessions, 2);
});

test('default path follows the cwd at creation time, not the module location', () => {
  const repoDefault = defaultVoiceUsagePath();
  assert.equal(repoDefault, path.join(process.cwd(), '.gev-cache', 'voice-usage.json'));
  inTempCwd((dir) => {
    const expected = path.join(dir, '.gev-cache', 'voice-usage.json');
    assert.equal(defaultVoiceUsagePath(), expected);
    const store = createVoiceUsageStore({ now: () => AT });
    assert.equal(store.filePath, expected);
    store.record({ seconds: 10, extrasUsd: 0 });
    assert.equal(fs.statSync(expected).mode & 0o777, 0o600);
    assert.equal(store.read().days[store.today()].seconds, 10);
  });
  assert.equal(defaultVoiceUsagePath(), repoDefault);
});
