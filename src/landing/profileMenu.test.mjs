import test from 'node:test';
import assert from 'node:assert/strict';
import { itemKeyAction, PROFILE_COPY, profileItems, profileModel, triggerKeyAction } from './profileMenu.js';

const me = (role, extra = {}) => ({
  configured: true,
  signedIn: true,
  user: { id: 'u1', name: 'Budi Santoso', email: 'budi@example.test', role, mustChangePassword: false, avatarUrl: null, ...extra },
});
const labels = (role) => profileItems(role).map((item) => item.label);

test('menu items per role: Open map first, Admin for admin+, Developer Console for super_admin only, Account, Sign out last', () => {
  assert.deepEqual(labels('user'), ['Open map', 'Account', 'Sign out']);
  assert.deepEqual(labels('admin'), ['Open map', 'Admin Panel', 'Account', 'Sign out']);
  assert.deepEqual(labels('super_admin'), ['Open map', 'Admin Panel', 'Developer Console', 'Account', 'Sign out']);
  assert.deepEqual(profileItems('super_admin').map((item) => item.href ?? item.action), ['/app', '/admin', '/dev', '/account', 'sign-out']);
});

test('profileModel: label names the user, photo path or initials, role label', () => {
  const withPhoto = profileModel(me('super_admin', { avatarUrl: '/api/me/avatar?v=ab12cd34' }));
  assert.equal(withPhoto.triggerLabel, 'Account menu for Budi Santoso');
  assert.equal(withPhoto.avatarSrc, '/api/me/avatar?v=ab12cd34');
  assert.equal(withPhoto.initials, 'BS');
  assert.equal(withPhoto.roleLabel, 'Super admin');
  assert.equal(profileModel(me('user')).avatarSrc, null);
  assert.equal(profileModel(me('user', { name: '' })).triggerLabel, 'Account menu for budi@example.test');
});

test('profileModel is null when signed out, failed, unconfigured, unknown role or a password change is pending', () => {
  assert.equal(profileModel(null), null);
  assert.equal(profileModel({ configured: true, signedIn: false }), null);
  assert.equal(profileModel({ ...me('admin'), configured: false }), null);
  assert.equal(profileModel(me('toString')), null);
  assert.equal(profileModel(me('user', { mustChangePassword: true })), null);
});

test('trigger keys: arrows open the menu at the first or last item, other keys are left to the button', () => {
  assert.equal(triggerKeyAction('ArrowDown'), 'open-first');
  assert.equal(triggerKeyAction('ArrowUp'), 'open-last');
  assert.equal(triggerKeyAction('Enter'), null);
  assert.equal(triggerKeyAction(' '), null);
});

test('item keys: arrows wrap, Home/End jump, Esc closes and returns focus, Tab closes and leaves focus alone', () => {
  assert.deepEqual(itemKeyAction('ArrowDown', 0, 3), { type: 'focus', index: 1 });
  assert.deepEqual(itemKeyAction('ArrowDown', 2, 3), { type: 'focus', index: 0 });
  assert.deepEqual(itemKeyAction('ArrowUp', 0, 3), { type: 'focus', index: 2 });
  assert.deepEqual(itemKeyAction('Home', 2, 3), { type: 'focus', index: 0 });
  assert.deepEqual(itemKeyAction('End', 0, 3), { type: 'focus', index: 2 });
  assert.deepEqual(itemKeyAction('Escape', 1, 3), { type: 'close', returnFocus: true });
  assert.deepEqual(itemKeyAction('Tab', 1, 3), { type: 'close', returnFocus: false });
  assert.equal(itemKeyAction('a', 1, 3), null);
  assert.equal(itemKeyAction('ArrowDown', 0, 0), null);
});

test('the sign-out confirmation copy is the agreed English wording', () => {
  assert.deepEqual({ ...PROFILE_COPY.signOutConfirm }, {
    title: 'Sign out?',
    body: "You'll need to sign in again to use EagleEye View.",
    cancel: 'Cancel',
    confirm: 'Sign out',
    pending: 'Signing out…',
  });
});
