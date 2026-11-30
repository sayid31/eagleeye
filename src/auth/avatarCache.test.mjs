import test from 'node:test';
import assert from 'node:assert/strict';
import { createAvatarCache } from './avatarCache.mjs';

test('entries expire after their ttl', () => {
  let t = 0;
  const cache = createAvatarCache({ now: () => t });
  cache.set('a', 1, 100);
  t = 99;
  assert.equal(cache.get('a'), 1);
  t = 100;
  assert.equal(cache.get('a'), undefined);
});

test('evicts the least recently used entry beyond max', () => {
  const cache = createAvatarCache({ max: 2 });
  cache.set('a', 1, 1000);
  cache.set('b', 2, 1000);
  cache.get('a');
  cache.set('c', 3, 1000);
  assert.equal(cache.get('b'), undefined);
  assert.equal(cache.get('a'), 1);
  assert.equal(cache.get('c'), 3);
  assert.equal(cache.size(), 2);
});
