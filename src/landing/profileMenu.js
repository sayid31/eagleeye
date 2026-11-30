// src/landing/profileMenu.js
/**
 * Pure model of the landing header's profile menu (avatar button + `role="menu"` list): who is shown, which items
 * their role gets, and the keyboard rules. The DOM wiring is in `profileMenuMount.js`.
 *
 * @module landing/profileMenu
 */

import { avatarSrc, initialsFor } from '../lib/avatarModel.js';
import { LANDING_ROUTES } from './landingCta.js';

export const PROFILE_COPY = Object.freeze({
  triggerLabel: (name) => `Account menu for ${name}`,
  menuLabel: 'Account',
  roles: Object.freeze({ super_admin: 'Super admin', admin: 'Admin', user: 'User' }),
  openMap: 'Open map',
  adminPanel: 'Admin Panel',
  developerConsole: 'Developer Console',
  account: 'Account',
  signOut: 'Sign out',
  signOutConfirm: Object.freeze({
    title: 'Sign out?',
    body: "You'll need to sign in again to use EagleEye View.",
    cancel: 'Cancel',
    confirm: 'Sign out',
    pending: 'Signing out…',
  }),
});

/**
 * @typedef {{id: string, label: string, href: string} | {id: 'sign-out', label: string, action: 'sign-out'}} ProfileItem
 * @typedef {{name: string, email: string, roleLabel: string, initials: string, avatarSrc: string | null,
 *   triggerLabel: string, items: ProfileItem[]}} ProfileModel
 */

/**
 * Menu items for a role: Open map, Admin Panel (admin+), Developer Console (super_admin), Account, Sign out.
 * @param {string} role
 * @returns {ProfileItem[]}
 */
export function profileItems(role) {
  const items = [{ id: 'map', label: PROFILE_COPY.openMap, href: LANDING_ROUTES.app }];
  if (role === 'admin' || role === 'super_admin') items.push({ id: 'admin', label: PROFILE_COPY.adminPanel, href: LANDING_ROUTES.admin });
  if (role === 'super_admin') items.push({ id: 'dev', label: PROFILE_COPY.developerConsole, href: LANDING_ROUTES.dev });
  items.push({ id: 'account', label: PROFILE_COPY.account, href: LANDING_ROUTES.account });
  items.push({ id: 'sign-out', label: PROFILE_COPY.signOut, action: 'sign-out' });
  return items;
}

/**
 * The profile menu for a `/api/me` payload, or `null` when the header should keep its sign-in button (signed out,
 * failed, unknown role) or the user must change the password first (then the header offers that instead).
 * @param {import('./landingCta.js').MePayload | null | undefined} me
 * @returns {ProfileModel | null}
 */
export function profileModel(me) {
  const user = me?.configured !== false && me?.signedIn === true ? me.user : null;
  if (!user || user.mustChangePassword === true || !Object.hasOwn(PROFILE_COPY.roles, user.role)) return null;
  const email = String(user.email ?? '');
  const name = String(user.name ?? '').trim() || email;
  return {
    name,
    email,
    roleLabel: PROFILE_COPY.roles[user.role],
    initials: initialsFor(user),
    avatarSrc: avatarSrc(user),
    triggerLabel: PROFILE_COPY.triggerLabel(name),
    items: profileItems(user.role),
  };
}

/**
 * What a key does while focus is on the trigger button. Enter/Space are the button's native click; Arrow keys also open.
 * @param {string} key
 * @returns {'open-first' | 'open-last' | null}
 */
export function triggerKeyAction(key) {
  if (key === 'ArrowDown') return 'open-first';
  if (key === 'ArrowUp') return 'open-last';
  return null;
}

/**
 * What a key does while focus is on a menu item. `Tab` closes without moving focus ourselves so the browser carries it onward.
 * @param {string} key
 * @param {number} index focused item
 * @param {number} count items in the menu
 * @returns {{type: 'focus', index: number} | {type: 'close', returnFocus: boolean} | null}
 */
export function itemKeyAction(key, index, count) {
  if (count <= 0) return null;
  switch (key) {
    case 'ArrowDown': return { type: 'focus', index: (index + 1) % count };
    case 'ArrowUp': return { type: 'focus', index: (index - 1 + count) % count };
    case 'Home': return { type: 'focus', index: 0 };
    case 'End': return { type: 'focus', index: count - 1 };
    case 'Escape': return { type: 'close', returnFocus: true };
    case 'Tab': return { type: 'close', returnFocus: false };
    default: return null;
  }
}
