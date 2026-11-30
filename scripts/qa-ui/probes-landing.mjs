// scripts/qa-ui/probes-landing.mjs
/**
 * Probes of the public landing page (skip link, theme control, mobile menu disclosure, per-role CTA) and of the
 * account banner on the map at phone width. Appended to PROBES by probes.mjs. The banner probe mocks `/api/me` (a
 * user with every capability off) because the throwaway accounts have all capabilities on.
 */
import assert from 'node:assert/strict';
import { answerJson, SETUPS } from './mocks.mjs';
import { focusInfo, press, tabUntil, waitForFocus } from './keyboard.mjs';

const MAIN = 'main#main-content';
const MENU_BUTTON = '.ld-menu-btn';
const NAV = '#ld-panel';
const visible = (page, selector) => page.$eval(selector, (el) => { const box = el.getBoundingClientRect(); return box.width > 0 && box.height > 0 && getComputedStyle(el).visibility !== 'hidden'; });
const heroCta = (page) => page.$eval('[data-cta-slot="hero"] a', (a) => ({ text: a.textContent.trim(), href: a.getAttribute('href') }));

const LOCKED_USER_ME = {
  configured: true, signedIn: true, home: '/app', googleSignIn: false,
  user: { id: 'qa-user', name: 'Budi User', email: 'user@example.test', role: 'user', capabilities: { layers: false, ai: false, premium: false } },
};

const PROFILE_BTN = '[data-cta-slot="nav"] .ld-profile__btn';
const PROFILE_MENU = '[data-cta-slot="nav"] .ld-profile__menu';
const ITEMS = `${PROFILE_MENU} [role="menuitem"]`;
const itemLabels = (page) => page.$$eval(ITEMS, (els) => els.map((el) => el.textContent.trim()));
const expandedOf = (page) => page.$eval(PROFILE_BTN, (el) => el.getAttribute('aria-expanded'));

const READY = `${MAIN} [data-cta-slot="hero"]:not([aria-busy])`;
const ctaProbe = (role, items) => ({
  id: `landing-cta-${role}`, role, viewport: 'desktop', theme: 'light', path: '/', waitFor: READY,
  async run(page) {
    if (role === 'anonymous') {
      assert.deepEqual(await heroCta(page), { text: 'Sign in', href: '/login' });
      assert.equal(await page.$eval('[data-cta-slot="nav"] a', (a) => a.getAttribute('href')), '/login');
      return;
    }
    assert.deepEqual(await heroCta(page), { text: 'Open map', href: '/app' });
    assert.equal(await page.$$eval('[data-cta-slot="hero"] > *', (els) => els.length), 1, 'one hero button');
    assert.equal(await page.$$eval('[data-cta-slot="nav"] a.ld-btn', (els) => els.length), 0, 'no header button');
    assert.equal(await page.$eval(PROFILE_BTN, (el) => el.getAttribute('aria-haspopup')), 'menu');
    assert.match(await page.$eval(PROFILE_BTN, (el) => el.getAttribute('aria-label')), /^Account menu for /);
    assert.equal(await expandedOf(page), 'false');
    await page.focus(PROFILE_BTN);
    await page.keyboard.press('Enter');
    assert.equal(await expandedOf(page), 'true');
    assert.deepEqual(await itemLabels(page), items);
  },
});

const profileKeyboardProbe = (id, viewport, setup, avatar) => ({
  id, role: 'super_admin', viewport, theme: 'dark', path: '/', waitFor: READY, setup,
  async run(page) {
    if (viewport === 'mobile') {
      await page.focus(MENU_BUTTON);
      await page.keyboard.press('Enter');
    }
    const photo = await page.$(`${PROFILE_BTN} .ld-avatar__img`);
    if (!avatar) assert.equal(photo, null, 'no photo, initials only');
    assert.equal(await page.$eval(`${PROFILE_BTN} .ld-avatar`, (el) => el.dataset.initials) !== '', true, 'initials are painted under the photo');
    await page.focus(PROFILE_BTN);
    await page.keyboard.press('Space');
    assert.equal(await expandedOf(page), 'true');
    await waitForFocus(page, `${ITEMS}:first-child`);
    await page.keyboard.press('ArrowDown');
    assert.equal((await focusInfo(page)).text, 'Admin Panel');
    assert.equal(await page.$eval(PROFILE_MENU, (el) => el.scrollWidth <= window.innerWidth && el.getBoundingClientRect().right <= window.innerWidth), true, 'menu stays inside the viewport');
    await page.keyboard.press('Escape');
    assert.equal(await expandedOf(page), 'false');
    await waitForFocus(page, PROFILE_BTN);
    await page.keyboard.press('Enter');
    await page.mouse.click(5, 400);
    assert.equal(await expandedOf(page), 'false', 'a click outside closes the menu');
    await page.focus(PROFILE_BTN);
    await page.keyboard.press('Enter');
    await press(page, 'Tab');
    assert.equal(await expandedOf(page), 'false', 'Tab closes the menu');
  },
});

/** @type {Array<{id: string, role: string, viewport: 'desktop' | 'mobile', theme: 'light' | 'dark', path: string, run: (page: import('puppeteer').Page, env: {url: string}) => Promise<void>, waitFor?: string, setup?: (page: import('puppeteer').Page) => Promise<void>}>} */
export const LANDING_PROBES = [
  {
    id: 'landing-skip-link', role: 'anonymous', viewport: 'desktop', theme: 'light', path: '/', waitFor: MAIN,
    async run(page) {
      await tabUntil(page, 'a[href="#main-content"]', { max: 2 });
      assert.match((await focusInfo(page)).text, /Skip to content/);
      await page.keyboard.press('Enter');
      await waitForFocus(page, MAIN);
    },
  },
  {
    id: 'landing-theme-control', role: 'anonymous', viewport: 'desktop', theme: 'light', path: '/', waitFor: MAIN,
    async run(page) {
      const state = () => page.evaluate(() => ({
        dark: document.documentElement.classList.contains('dark'), stored: localStorage.getItem('gev-theme'),
        pressed: [...document.querySelectorAll('.ld-theme [aria-pressed="true"]')].map((el) => el.getAttribute('aria-label')),
      }));
      assert.deepEqual(await state(), { dark: false, stored: 'light', pressed: ['Light'] });
      await page.focus('.ld-theme [data-theme-value="dark"]');
      await page.keyboard.press('Enter');
      assert.deepEqual(await state(), { dark: true, stored: 'dark', pressed: ['Dark'] });
      assert.equal(await page.$$eval('.ld-theme button', (els) => els.length), 2, 'only Light and Dark are offered');
      await page.focus('.ld-theme [data-theme-value="light"]');
      await page.keyboard.press('Space');
      assert.deepEqual(await state(), { dark: false, stored: 'light', pressed: ['Light'] });
    },
  },
  {
    id: 'landing-mobile-menu', role: 'anonymous', viewport: 'mobile', theme: 'dark', path: '/', waitFor: MAIN,
    async run(page) {
      const expanded = () => page.$eval(MENU_BUTTON, (el) => el.getAttribute('aria-expanded'));
      assert.equal(await visible(page, NAV), false, 'panel is collapsed on a phone');
      assert.equal(await expanded(), 'false');
      await page.focus(MENU_BUTTON);
      await page.keyboard.press('Enter');
      assert.equal(await expanded(), 'true');
      assert.equal(await visible(page, NAV), true);
      assert.equal(await page.$eval(MENU_BUTTON, (el) => el.getAttribute('aria-controls')), 'ld-panel');
      await press(page, 'Tab');
      assert.equal((await focusInfo(page, NAV)).inside, true, 'Tab leads into the opened menu');
      await page.keyboard.press('Escape');
      assert.equal(await expanded(), 'false');
      assert.equal(await visible(page, NAV), false);
      await waitForFocus(page, MENU_BUTTON);
      await page.keyboard.press('Space');
      await page.click(`${NAV} .ld-nav a[href="#sumber"]`);
      assert.equal(await expanded(), 'false', 'choosing a link closes the menu');
    },
  },
  ctaProbe('anonymous'),
  ctaProbe('user', ['Open map', 'Account', 'Sign out']),
  ctaProbe('admin', ['Open map', 'Admin Panel', 'Account', 'Sign out']),
  ctaProbe('super_admin', ['Open map', 'Admin Panel', 'Developer Console', 'Account', 'Sign out']),
  profileKeyboardProbe('landing-profile-menu-keyboard', 'desktop', SETUPS.signedInNoAvatar, false),
  profileKeyboardProbe('landing-profile-menu-phone-avatar', 'mobile', SETUPS.signedInAvatar, true),
  {
    id: 'map-account-banner-phone', role: 'user', viewport: 'mobile', theme: 'dark', path: '/app', waitFor: '#account-banner',
    setup: (page) => answerJson(page, { '/api/me': LOCKED_USER_ME }),
    async run(page) {
      const geometry = await page.evaluate(() => {
        const box = (selector) => { const el = document.querySelector(selector); if (!el) return null; const { top, bottom, left, right, width, height } = el.getBoundingClientRect(); return { top, bottom, left, right, width, height }; };
        const banner = box('#account-banner');
        const header = ['#title-bar', '#top-center-actions', '#camera-angle-row'].map(box).filter((rect) => rect && rect.height > 0);
        return { banner, headerBottom: Math.max(0, ...header.map((rect) => rect.bottom)), scrollWidth: document.documentElement.scrollWidth, innerWidth: window.innerWidth };
      });
      assert.ok(geometry.banner.top >= geometry.headerBottom, `banner (top ${geometry.banner.top}) starts below the header controls (${geometry.headerBottom})`);
      assert.ok(geometry.banner.left >= 0 && geometry.banner.right <= geometry.innerWidth, 'banner stays inside the viewport');
      assert.ok(geometry.scrollWidth <= geometry.innerWidth, 'no horizontal scroll');
      const close = await page.$eval('.account-banner-close', (el) => { const box = el.getBoundingClientRect(); return { width: box.width, height: box.height }; });
      assert.ok(close.width >= 24 && close.height >= 24, `dismiss target ${close.width}x${close.height}`);
      await page.focus('.account-banner-close');
      await page.keyboard.press('Enter');
      await page.waitForFunction(() => !document.querySelector('#account-banner'), { timeout: 3000 });
    },
  },
];
