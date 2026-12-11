// Delayed, race-safe "searching" state for the location search. Fast lookups
// never flash an indicator; only the latest query may clear it.

/** Fired on `window` with `detail: {loading: boolean}` when the indicator toggles. */
export const SEARCH_LOADING_EVENT = 'gev:location-search-loading';

/** A lookup shorter than this shows no indicator (avoids flicker). */
export const SEARCH_LOADING_DELAY_MS = 250;

/**
 * Track the loading state of the latest search query.
 * @param {{onChange: (loading: boolean) => void, delayMs?: number,
 *   setTimer?: typeof setTimeout, clearTimer?: typeof clearTimeout}} deps
 * @returns {{begin: (id: unknown) => void, end: (id: unknown) => void, cancel: () => void}}
 */
export function createSearchLoadingState({
  onChange,
  delayMs = SEARCH_LOADING_DELAY_MS,
  setTimer = setTimeout,
  clearTimer = clearTimeout,
}) {
  let latest = null;
  let timer = null;
  let visible = false;

  const reset = () => {
    if (timer !== null) clearTimer(timer);
    timer = null;
    latest = null;
    if (visible) {
      visible = false;
      onChange(false);
    }
  };

  return {
    /** Start tracking `id`; it supersedes any earlier query. */
    begin(id) {
      if (timer !== null) clearTimer(timer);
      latest = id;
      timer = setTimer(() => {
        timer = null;
        if (!visible) {
          visible = true;
          onChange(true);
        }
      }, delayMs);
    },
    /** Finish `id` (success, error, empty, abort); ignored unless it is the latest. */
    end(id) {
      if (id === latest) reset();
    },
    /** Clear whatever is pending, regardless of query. */
    cancel: reset,
  };
}
