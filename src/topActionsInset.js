// Keeps the 2D/3D pill (.globe-angle-seg) clear of the top-right action buttons.
//
// The pill is fixed to the right edge, left of #top-center-actions. That nav
// holds 3 buttons by default and the account chrome appends Admin and Sign out,
// so its width varies from 3 to 5 or more buttons. style.css sizes the pill's
// `right` from `--top-actions-count`; this module is what keeps that number equal
// to the nav's real button count, however the buttons got there.

/** The custom property style.css reads for the nav's button count. */
export const TOP_ACTIONS_COUNT_VAR = '--top-actions-count';

/**
 * Write the nav's current button count to the root element.
 * @param {{querySelectorAll: (selector: string) => ArrayLike<unknown>}} nav
 * @param {{style: {setProperty: (name: string, value: string) => void}}} root
 * @returns {number} the count written
 */
export function syncTopActionsCount(nav, root) {
  const count = nav.querySelectorAll('button').length;
  root.style.setProperty(TOP_ACTIONS_COUNT_VAR, String(count));
  return count;
}

/**
 * Sync now and again whenever a button is added to or removed from the nav.
 * @param {HTMLElement} nav #top-center-actions
 * @param {HTMLElement} root the element carrying the custom property (the document element)
 * @param {typeof MutationObserver} [ObserverCtor] injectable for tests; without one only the first sync runs
 * @returns {() => void} stops watching
 */
export function watchTopActionsCount(nav, root, ObserverCtor = globalThis.MutationObserver) {
  syncTopActionsCount(nav, root);
  if (typeof ObserverCtor !== 'function') return () => {};
  const observer = new ObserverCtor(() => syncTopActionsCount(nav, root));
  observer.observe(nav, { childList: true });
  return () => observer.disconnect();
}
