// src/voice/voiceSettingsStore.mjs
/**
 * Disk persistence for voice settings: one JSON file, deliberately NOT the
 * `.env` credential store, so settings and API keys never share a file.
 *
 * Writes mirror the key store's discipline (temp file 0600 'wx', fsync, atomic
 * rename, refuse a symlinked target). Reads never throw: a missing file is the
 * defaults; an unreadable or invalid file is ALSO the defaults (old behavior)
 * and is reported via `valid:false` so the panel can tell the owner.
 *
 * @module voice/voiceSettingsStore
 */

import fs from 'node:fs';
import path from 'node:path';
import { writeJsonFileAtomic } from '../server/atomicJsonFile.mjs';
import { runtimeCacheDir } from '../server/runtimeRoot.mjs';
import { normalizeStoredSettings } from './voiceSettingsCore.mjs';

/**
 * Default location: `<cwd>/.gev-cache/voice-settings.json` (gitignored), resolved
 * when called so a later `process.chdir` into the app root is honored.
 * @param {{cwd?: string}} [options]
 * @returns {string}
 */
export function defaultVoiceSettingsPath({ cwd = process.cwd() } = {}) {
  return path.join(runtimeCacheDir({ cwd }), 'voice-settings.json');
}

/**
 * @param {{filePath?: string, fileSystem?: typeof fs}} [options]
 * @returns {{read: () => {settings: object, valid: boolean}, write: (settings: object) => void, filePath: string}}
 */
export function createVoiceSettingsStore({ filePath = defaultVoiceSettingsPath(), fileSystem = fs } = {}) {
  function read() {
    let text;
    try {
      text = fileSystem.readFileSync(filePath, 'utf8');
    } catch (error) {
      if (error?.code === 'ENOENT') return normalizeStoredSettings(null);
      return { ...normalizeStoredSettings(undefined), valid: false };
    }
    try {
      return normalizeStoredSettings(JSON.parse(text));
    } catch {
      return { ...normalizeStoredSettings(undefined), valid: false };
    }
  }

  function write(settings) {
    writeJsonFileAtomic(filePath, settings, { fileSystem, label: 'voice settings' });
  }

  return { read, write, filePath };
}
