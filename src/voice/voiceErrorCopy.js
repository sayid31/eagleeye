// src/voice/voiceErrorCopy.js
/**
 * What the person sees when voice fails. The raw failure (provider, HTTP
 * status, upstream body) goes to the Server Log only, never to this toast.
 *
 * @module voice/voiceErrorCopy
 */

export const VOICE_ERROR_TITLE = 'Voice error';
export const VOICE_ERROR_GENERIC = 'Voice is unavailable right now. Please try again later.';
export const VOICE_ERROR_MIC_BLOCKED = 'Microphone permission is blocked. Allow it in the browser, then try again.';
/** Browser errors raised when the person (or policy) denies the microphone. */
const MIC_DENIED = /NotAllowedError|PermissionDeniedError|Permission denied|SecurityError/i;

/**
 * Plain-language toast line for a raw voice failure. Pure.
 * @param {unknown} detail Raw failure text (never shown).
 * @returns {string}
 */
export function voiceErrorMessage(detail) {
  return MIC_DENIED.test(String(detail ?? '')) ? VOICE_ERROR_MIC_BLOCKED : VOICE_ERROR_GENERIC;
}
