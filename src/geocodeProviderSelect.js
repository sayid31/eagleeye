// src/geocodeProviderSelect.js
/**
 * Which forward-geocode provider answers (src/geocodeProvider.js). Pure.
 *
 * @module geocodeProviderSelect
 */

/**
 * Place search is a `premium` feature: an account without that toggle gets
 * `'none'` (no provider, no network call). With it, Google answers only when it
 * is requested (`GEOCODE_PROVIDER=google`) AND the Google proxy can answer
 * (the server has a key); anything else uses keyless Nominatim.
 * @param {{requested?: string | null, googleAvailable?: boolean, premium?: boolean}} [input]
 * @returns {'google' | 'nominatim' | 'none'}
 */
export function selectGeocodeProvider({ requested, googleAvailable = false, premium = true } = {}) {
  if (premium !== true) return 'none';
  const wantsGoogle = String(requested || 'nominatim').trim().toLowerCase() === 'google';
  return wantsGoogle && googleAvailable === true ? 'google' : 'nominatim';
}
