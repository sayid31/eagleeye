import test from 'node:test';
import assert from 'node:assert/strict';
import { avatarSrc, initialsFor } from './avatarModel.js';

test('initialsFor: name first, then the email local part, never empty', () => {
  assert.equal(initialsFor({ name: 'Budi Santoso', email: 'x@y.test' }), 'BS');
  assert.equal(initialsFor({ name: '', email: 'ani.wijaya@y.test' }), 'AW');
  assert.equal(initialsFor(null), '?');
});

test('avatarSrc returns only a same-origin path and is null-safe', () => {
  assert.equal(avatarSrc({ avatarUrl: '/api/me/avatar?v=ab12cd34' }), '/api/me/avatar?v=ab12cd34');
  for (const bad of [null, undefined, '', 'https://evil.example/a.png', '//evil.example/a.png', '/\\evil.example', 42, 'javascript:alert(1)']) {
    assert.equal(avatarSrc({ avatarUrl: bad }), null, String(bad));
  }
  assert.equal(avatarSrc(null), null);
  assert.equal(avatarSrc(undefined), null);
});
