import { test } from 'node:test';
import assert from 'node:assert/strict';
import { voiceErrorMessage, VOICE_ERROR_GENERIC, VOICE_ERROR_MIC_BLOCKED } from './voiceErrorCopy.js';

test('a raw 401 body with key words shows only the generic line', () => {
  const raw = 'GPT-Live SDP failed: HTTP 401 - { "error": { "message": "Your API key has expired sk-abc", "code": "expired_secret_key" } }';
  const text = voiceErrorMessage(raw);
  assert.equal(text, VOICE_ERROR_GENERIC);
  assert.doesNotMatch(text, /GPT|HTTP|401|key|sk-|OpenAI/i);
});

test('a microphone denial keeps a short specific hint without provider detail', () => {
  assert.equal(voiceErrorMessage('NotAllowedError: Permission denied'), VOICE_ERROR_MIC_BLOCKED);
});

test('missing detail falls back to the generic line', () => {
  assert.equal(voiceErrorMessage(undefined), VOICE_ERROR_GENERIC);
});
