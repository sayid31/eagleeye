import test from 'node:test';
import assert from 'node:assert/strict';
import { avatarUrlFor, avatarVersion, parseAllowedAvatarUrl, sizedAvatarUpstream } from './avatarUrl.mjs';

test('allowlist accepts Google photo hosts over https', () => {
  assert.equal(parseAllowedAvatarUrl('https://lh3.googleusercontent.com/a/ACg8oc=s96-c')?.hostname, 'lh3.googleusercontent.com');
  assert.equal(parseAllowedAvatarUrl('https://lh4.googleusercontent.com/photo.jpg')?.hostname, 'lh4.googleusercontent.com');
});

test('allowlist rejects http, other hosts, userinfo tricks, ports, IPs and junk', () => {
  for (const bad of [
    'http://lh3.googleusercontent.com/a',
    'https://evil.example/a.png',
    'https://lh3.googleusercontent.com@evil.example/a',
    'https://user:pw@lh3.googleusercontent.com/a',
    'https://lh3.googleusercontent.com.evil.example/a',
    'https://evilgoogleusercontent.com/a',
    'https://lh3.googleusercontent.com:8443/a',
    'https://127.0.0.1/a',
    'https://[::1]/a',
    'https://142.250.80.46/a',
    'javascript:alert(1)',
    'not a url', '', null, undefined, 42,
  ]) {
    assert.equal(parseAllowedAvatarUrl(bad), null, String(bad));
  }
});

test('avatarVersion is 8 stable hex chars; avatarUrlFor is null unless allowlisted', () => {
  const image = 'https://lh3.googleusercontent.com/a/x=s96-c';
  assert.match(avatarVersion(image), /^[0-9a-f]{8}$/);
  assert.equal(avatarVersion(image), avatarVersion(image));
  assert.equal(avatarUrlFor(image), `/api/me/avatar?v=${avatarVersion(image)}`);
  assert.equal(avatarUrlFor('https://evil.example/a'), null);
  assert.equal(avatarUrlFor(null), null);
});

test('sizedAvatarUpstream rewrites the size suffix and leaves other URLs alone', () => {
  const sized = (value) => sizedAvatarUpstream(new URL(value));
  assert.equal(sized('https://lh3.googleusercontent.com/a/x=s96-c'), 'https://lh3.googleusercontent.com/a/x=s128-c');
  assert.equal(sized('https://lh3.googleusercontent.com/a/x=s64'), 'https://lh3.googleusercontent.com/a/x=s128');
  assert.equal(sized('https://lh3.googleusercontent.com/a/x'), 'https://lh3.googleusercontent.com/a/x');
});
