import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createJsxLoader } from '../../testing/jsxLoader.mjs';

const loader = await createJsxLoader();
after(() => loader.close());
const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');

test('the sign-out confirmation wording is the agreed English copy', async () => {
  const { SHELL_COPY } = await loader.load('src/copy/en/shell.js');
  assert.equal(SHELL_COPY.signOutConfirm.title, 'Sign out?');
  assert.equal(SHELL_COPY.signOutConfirm.impact, "You'll need to sign in again to use EagleEye View.");
  assert.equal(SHELL_COPY.signOut, 'Sign out');
  assert.equal(SHELL_COPY.signingOut, 'Signing out…');
});

test('UserMenu never signs out from the menu item itself: the item only arms the confirmation', () => {
  const source = read('./UserMenu.jsx');
  assert.doesNotMatch(source, /onSelect=\{onSignOut\}/);
  assert.match(source, /<ConfirmDialog[\s\S]*destructive[\s\S]*onConfirm=\{onSignOut\}/);
  assert.match(source, /onCloseAutoFocus=\{afterMenuClose\}/, 'the dialog opens after the menu has closed');
});

test('UserMenu renders the sign-out item and keeps the dialog closed until chosen', async () => {
  const { UserMenu } = await loader.load('src/components/app/UserMenu.jsx');
  const { AppProviders } = await loader.load('src/components/app/AppProviders.jsx');
  const { SidebarProvider } = await loader.load('src/components/ui/sidebar.jsx');
  let calls = 0;
  const html = renderToStaticMarkup(h(AppProviders, null, h(SidebarProvider, null, h(UserMenu, { user: { email: 'a@example.test', role: 'user' }, onSignOut: () => { calls += 1; } }))));
  assert.equal(calls, 0);
  assert.doesNotMatch(html, /role="alertdialog"/);
});

test('AccountLayout: the header Sign out button only opens the confirmation, which carries the Signing out label', async () => {
  const { AccountLayout } = await loader.load('src/login/AccountLayout.jsx');
  const { AppProviders } = await loader.load('src/components/app/AppProviders.jsx');
  const html = renderToStaticMarkup(h(AppProviders, null, h(AccountLayout, { title: 'Account' }, h('p', null, 'x'))));
  assert.match(html, />Sign out</);
  assert.doesNotMatch(html, /role="alertdialog"/);
  const source = read('../../login/AccountLayout.jsx');
  assert.match(source, /onClick=\{\(\) => setConfirmOpen\(true\)\}/);
  assert.match(source, /busyLabel=\{ACCOUNT_COPY\.signingOut\}[\s\S]*onConfirm=\{signOut\}/);
});

test('AdminLayout hands UserMenu a sign-out that returns the promise, so the dialog stays busy until the page leaves', () => {
  assert.match(read('../../admin/AdminLayout.jsx'), /onSignOut=\{\(\) => signOutAndLeave\(\)\}/);
});
