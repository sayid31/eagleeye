// src/geocodePremium.js
/**
 * The client side of "place search needs the `premium` toggle": the lock flag,
 * the typed refusal, and the search-box lock. The server stays the guard
 * (`/api/nominatim/search` and `/api/google/*` are `premium`-gated).
 *
 * @module geocodePremium
 */

/** Why search is off, shown on the disabled search boxes and spoken by voice. */
export const PREMIUM_SEARCH_REASON = 'Search needs Premium, which an admin has not allowed yet';

/** `reason` of a refused search, as recorded in the Action Log. */
export const PREMIUM_REQUIRED_REASON_CODE = 'premium-required';

/** A place search was refused because the account lacks `premium`; no request was made. */
export class PremiumRequiredError extends Error {
  constructor() {
    super(PREMIUM_SEARCH_REASON);
    this.name = 'PremiumRequiredError';
    this.reason = PREMIUM_REQUIRED_REASON_CODE;
  }
}

/** @param {unknown} error @returns {boolean} */
export function isPremiumRequiredError(error) {
  return error instanceof PremiumRequiredError;
}

/**
 * Whether the signed-in account may search places. Set to locked by
 * `lockPremium` (src/app-access/accessEffects.js).
 * @param {{__PREMIUM_LOCKED__?: boolean} | undefined} [win]
 * @returns {boolean}
 */
export function premiumSearchAllowed(win = globalThis.window) {
  return win?.__PREMIUM_LOCKED__ !== true;
}

/** Element ids of the two search boxes: the top-bar shell box and the legacy panel box. */
const SEARCH_INPUT_IDS = Object.freeze(['shell-search-input', 'location-search']);

/**
 * Disable both search boxes and show the reason on them.
 * @param {{getElementById?: (id: string) => HTMLInputElement | null} | undefined} doc
 */
export function lockSearchInputs(doc = globalThis.document) {
  for (const id of SEARCH_INPUT_IDS) {
    const input = doc?.getElementById?.(id);
    if (!input) continue;
    input.disabled = true;
    input.setAttribute('placeholder', PREMIUM_SEARCH_REASON);
    input.setAttribute('title', PREMIUM_SEARCH_REASON);
    input.setAttribute('aria-label', PREMIUM_SEARCH_REASON);
  }
}
