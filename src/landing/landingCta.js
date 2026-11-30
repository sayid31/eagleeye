// src/landing/landingCta.js
/**
 * Session-aware call-to-action for the public landing page. Pure: the caller
 * fetches `/api/me` (v2) and passes the payload — or `null` when the request
 * failed or timed out — and renders whatever comes back.
 *
 * @module landing/landingCta
 */

/** Routes the landing links to (plan/auth/02-routes-pages.md). */
export const LANDING_ROUTES = Object.freeze({
  login: '/login',
  app: '/app',
  admin: '/admin',
  dev: '/dev',
  account: '/account',
  changePassword: '/account/password',
});

/**
 * @typedef {{label: string, href: string}} CtaLink
 * @typedef {{label: string, action: 'sign-out'}} CtaAction
 * @typedef {{primary: CtaLink, secondary: Array<CtaLink | CtaAction>}} LandingCta
 * @typedef {{id: string, name?: string, email?: string,
 *   role: 'user' | 'admin' | 'super_admin', mustChangePassword?: boolean}} MeUser
 * @typedef {{configured?: boolean, signedIn?: boolean, user?: MeUser, home?: string}} MePayload
 */

const SIGN_OUT = Object.freeze({ label: 'Sign out', action: 'sign-out' });
const OPEN_MAP = Object.freeze({ label: 'Open map', href: LANDING_ROUTES.app });
const KNOWN_ROLES = Object.freeze(['user', 'admin', 'super_admin']);

/**
 * Hero buttons given the `/api/me` payload. Every signed-in role gets ONE button, "Open map"; the account actions
 * live in the header profile menu (`profileMenu.js`). Signed out, unconfigured, failed (`null`) or an unknown role
 * fall back to "Sign in"; `mustChangePassword` outranks the role. "Request access" is added only for visitors who
 * are not signed in, and only when a contact is set.
 * @param {MePayload | null | undefined} me
 * @param {{accessContact?: string | null}} [options] validated contact href
 * @returns {LandingCta}
 */
export function landingCta(me, { accessContact = null } = {}) {
  const user = me?.configured !== false && me?.signedIn === true ? me.user : null;
  if (user?.mustChangePassword === true) {
    return {
      primary: { label: 'Change Password', href: LANDING_ROUTES.changePassword },
      secondary: [{ ...SIGN_OUT }],
    };
  }
  if (user && KNOWN_ROLES.includes(user.role)) return { primary: { ...OPEN_MAP }, secondary: [] };
  return {
    primary: { label: 'Sign in', href: LANDING_ROUTES.login },
    secondary: accessContact ? [{ label: 'Request access', href: accessContact }] : [],
  };
}
