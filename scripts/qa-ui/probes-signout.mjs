// scripts/qa-ui/probes-signout.mjs
/**
 * Keyboard probes of the sign-out confirmation on the landing profile menu (native <dialog>), on the account page and
 * on the /dev sidebar account menu (React AlertDialog). `/api/auth/sign-out` is answered by a mock so the throwaway
 * session survives and calls can be counted; `/api/me` is mocked as a signed-in super admin. The map (`/app`) is not
 * probed: the harness cannot start it signed in, so its dialog is covered by the unit tests only.
 */
import assert from 'node:assert/strict';
import { focusInfo, press, waitForFocus } from './keyboard.mjs';

const ME = {
  configured: true, signedIn: true, home: '/app', googleSignIn: false,
  user: { id: 'qa-dev', name: 'Dev Owner', email: 'dev@example.test', role: 'super_admin', capabilities: { layers: true, ai: true, premium: true }, avatarUrl: null },
};

/** Signed-in `/api/me` plus a counted sign-out (`page.signOutCalls`); everything else reaches the real server. */
async function mockSignOut(page) {
  page.signOutCalls = 0;
  await page.setRequestInterception(true);
  page.on('request', (request) => {
    if (request.isInterceptResolutionHandled()) return;
    const url = new URL(request.url());
    if (url.pathname === '/api/me') void request.respond({ status: 200, contentType: 'application/json', body: JSON.stringify(ME) });
    else if (url.pathname === '/api/auth/sign-out' && request.method() === 'POST') {
      page.signOutCalls += 1;
      void request.respond({ status: 200, contentType: 'application/json', body: '{"success":true}' });
    } else void request.continue();
  });
}

/** Wait (up to 3 s) for the mocked sign-out to have been called exactly `count` times. */
async function waitForCalls(page, count) {
  for (let tries = 0; tries < 60 && page.signOutCalls < count; tries += 1) await new Promise((resolve) => setTimeout(resolve, 50));
  assert.equal(page.signOutCalls, count, `sign-out calls: ${page.signOutCalls}`);
}

/** Shared dialog checks once it is open: role, labels, focus on Cancel, Tab cycles Cancel -> Sign out and stays inside. */
async function expectOpenDialog(page, selector) {
  await page.waitForSelector(selector, { visible: true });
  const state = await page.$eval(selector, (dialog) => ({
    labelledBy: document.getElementById(dialog.getAttribute('aria-labelledby'))?.textContent.trim(),
    describedBy: document.getElementById(dialog.getAttribute('aria-describedby'))?.textContent.trim(),
    width: dialog.getBoundingClientRect().width, right: dialog.getBoundingClientRect().right, innerWidth: window.innerWidth,
    scrollWidth: document.documentElement.scrollWidth,
  }));
  assert.equal(state.labelledBy, 'Sign out?');
  assert.equal(state.describedBy, "You'll need to sign in again to use EagleEye View.");
  assert.ok(state.right <= state.innerWidth && state.scrollWidth <= state.innerWidth, `dialog fits ${state.innerWidth}px: ${JSON.stringify(state)}`);
  assert.equal((await focusInfo(page, selector)).text, 'Cancel', 'initial focus is on Cancel');
  await press(page, 'Tab');
  assert.equal((await focusInfo(page, selector)).text, 'Sign out', 'Tab order: Cancel -> Sign out');
  await press(page, 'Tab');
  assert.equal((await focusInfo(page, selector)).inside, true, 'focus stays inside the dialog');
  await press(page, 'Tab');
  assert.equal((await focusInfo(page, selector)).text, 'Sign out');
}

const closed = (page, selector) => page.waitForFunction((s) => !document.querySelector(s), { timeout: 3000 }, selector);

const PROFILE_BTN = '[data-cta-slot="nav"] .ld-profile__btn';
const LANDING_DIALOG = 'dialog.gev-confirm[open]';
const READY = 'main#main-content [data-cta-slot="hero"]:not([aria-busy])';

const landingProbe = (id, viewport) => ({
  id, role: 'super_admin', viewport, theme: 'light', path: '/', waitFor: READY, setup: mockSignOut,
  async run(page) {
    if (viewport === 'mobile') {
      await page.focus('.ld-menu-btn');
      await page.keyboard.press('Enter');
    }
    const openFromMenu = async () => {
      await page.focus(PROFILE_BTN);
      await page.keyboard.press('Enter');
      await page.keyboard.press('End');
      assert.equal((await focusInfo(page)).text, 'Sign out');
      await page.keyboard.press('Enter');
    };
    await openFromMenu();
    await expectOpenDialog(page, LANDING_DIALOG);
    await page.keyboard.press('Escape');
    await closed(page, LANDING_DIALOG);
    await waitForFocus(page, PROFILE_BTN);
    assert.equal(page.signOutCalls, 0, 'Esc does not sign out');
    await openFromMenu();
    await page.waitForSelector(LANDING_DIALOG);
    await page.click(`${LANDING_DIALOG} .gev-confirm__btn:first-of-type`);
    await closed(page, LANDING_DIALOG);
    await waitForFocus(page, PROFILE_BTN);
    assert.equal(page.signOutCalls, 0, 'Cancel does not sign out');
    await openFromMenu();
    await page.waitForSelector(LANDING_DIALOG);
    await press(page, 'Tab');
    await page.keyboard.press('Enter');
    await waitForCalls(page, 1);
  },
});

const ALERT = '[role="alertdialog"]';
const USER_MENU = '[data-account-menu]';

const adminProbe = {
  id: 'dev-sidebar-sign-out-confirm', role: 'super_admin', viewport: 'desktop', theme: 'light', path: '/dev', setup: mockSignOut,
  async run(page) {
    const openFromMenu = async () => {
      await page.focus(USER_MENU);
      await page.keyboard.press('Enter');
      await page.waitForSelector('[role="menu"]');
      await waitForFocus(page, '[role="menu"] [role^="menuitem"]');
      await page.keyboard.press('End');
      await page.waitForFunction(() => document.activeElement?.textContent.trim() === 'Sign out', { timeout: 3000 });
      await page.keyboard.press('Enter');
    };
    await openFromMenu();
    await expectOpenDialog(page, ALERT);
    await page.keyboard.press('Escape');
    await closed(page, ALERT);
    await waitForFocus(page, USER_MENU);
    assert.equal(page.signOutCalls, 0, 'Esc does not sign out');
    await openFromMenu();
    await page.waitForSelector(ALERT);
    await press(page, 'Tab');
    await page.keyboard.press('Enter');
    await waitForCalls(page, 1);
  },
};

const accountProbe = {
  id: 'account-sign-out-confirm', role: 'super_admin', viewport: 'mobile', theme: 'dark', path: '/account', setup: mockSignOut,
  async run(page) {
    const button = 'header button:last-of-type';
    await page.waitForSelector('header button');
    await page.focus(button);
    await page.keyboard.press('Enter');
    await expectOpenDialog(page, ALERT);
    await page.keyboard.press('Escape');
    await closed(page, ALERT);
    await waitForFocus(page, button);
    assert.equal(page.signOutCalls, 0, 'Esc does not sign out');
    await page.keyboard.press('Enter');
    await page.waitForSelector(ALERT);
    await press(page, 'Tab');
    await page.keyboard.press('Enter');
    await waitForCalls(page, 1);
  },
};

export const SIGNOUT_PROBES = [landingProbe('landing-sign-out-confirm', 'desktop'), landingProbe('landing-sign-out-confirm-phone', 'mobile'), adminProbe, accountProbe];
