import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createJsxLoader } from '../../testing/jsxLoader.mjs';

const loader = await createJsxLoader();
after(() => loader.close());

async function renderMenu(user) {
  const { UserMenu } = await loader.load('src/components/app/UserMenu.jsx');
  const { AppProviders } = await loader.load('src/components/app/AppProviders.jsx');
  const { SidebarProvider } = await loader.load('src/components/ui/sidebar.jsx');
  return renderToStaticMarkup(h(AppProviders, null, h(SidebarProvider, null, h(UserMenu, { user, onSignOut() {} }))));
}

test('UserMenu without a photo shows the initials', async () => {
  const html = await renderMenu({ name: 'Budi Santoso', email: 'budi@example.test', role: 'admin', avatarUrl: null });
  assert.match(html, /data-slot="avatar-fallback"[^>]*>BS</);
  assert.doesNotMatch(html, /<img/);
});

test('UserMenu with a photo mounts the avatar image with empty alt, and keeps the initials as the fallback', async () => {
  const { avatarSrc } = await loader.load('src/lib/avatarModel.js');
  const user = { name: 'Budi Santoso', email: 'budi@example.test', role: 'super_admin', avatarUrl: '/api/me/avatar?v=ab12cd34' };
  assert.equal(avatarSrc(user), '/api/me/avatar?v=ab12cd34');
  const html = await renderMenu(user);
  // Radix mounts the <img> only after the browser reports it loaded; until then (and on error) the initials show.
  assert.match(html, /data-slot="avatar-fallback"[^>]*>BS</);
  const source = readFileSync(new URL('./UserMenu.jsx', import.meta.url), 'utf8');
  assert.match(source, /<AvatarImage src=\{photo\} alt=""/);
});

test('UserMenu no longer holds the map or area links (they live in the sidebar "Switch to" group)', async () => {
  const source = readFileSync(new URL('./UserMenu.jsx', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /openMap|areaLink|mapHref|areaSwitch/);
  assert.match(source, /SHELL_COPY\.signOut\b/);
  const html = await renderMenu({ email: 'a@b.test', role: 'super_admin' });
  assert.doesNotMatch(html, /Open map|Open Admin area|Open Developer area/);
});

test('UserMenu ignores a non-same-origin avatarUrl and shows initials', async () => {
  const html = await renderMenu({ name: 'Budi Santoso', email: 'budi@example.test', role: 'user', avatarUrl: 'https://evil.example/a.png' });
  assert.doesNotMatch(html, /evil\.example/);
  assert.match(html, /data-slot="avatar-fallback"[^>]*>BS</);
});
