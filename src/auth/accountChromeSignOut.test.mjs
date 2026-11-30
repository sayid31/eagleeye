import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SIGN_OUT_COPY } from './accountChrome.js';

test('the map sign-out confirmation copy is the agreed English wording', () => {
  assert.deepEqual({ ...SIGN_OUT_COPY }, {
    label: 'Sign out',
    title: 'Sign out?',
    body: "You'll need to sign in again to use EagleEye View.",
    cancel: 'Cancel',
    pending: 'Signing out…',
  });
});

test('the map Sign out button only opens the confirmation; the sign-out runs as its onConfirm', () => {
  const source = readFileSync(new URL('./accountChrome.js', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /onClick: \(\) => \{ void signOut\(\); \}/);
  assert.match(source, /openConfirmDialog\(doc, \{[\s\S]*onConfirm: signOut,[\s\S]*opener: button/);
});
