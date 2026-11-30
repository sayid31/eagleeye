// src/auth/avatarCache.mjs
/**
 * In-memory LRU with a TTL for avatar bytes (and short-lived failures).
 * Memory only on purpose: photos are personal data, a restart costs one
 * upstream fetch per user, and nothing then lands on disk.
 *
 * @module auth/avatarCache
 */

/**
 * @param {{max?: number, now?: () => number}} [options]
 * @returns {{get: (key: string) => any, set: (key: string, value: any, ttlMs: number) => void, size: () => number}}
 */
export function createAvatarCache({ max = 200, now = () => Date.now() } = {}) {
  const entries = new Map();
  return {
    get(key) {
      const hit = entries.get(key);
      if (!hit) return undefined;
      entries.delete(key);
      if (hit.until <= now()) return undefined;
      entries.set(key, hit); // re-insert: most recently used goes last
      return hit.value;
    },
    set(key, value, ttlMs) {
      entries.delete(key);
      entries.set(key, { value, until: now() + ttlMs });
      while (entries.size > max) entries.delete(entries.keys().next().value);
    },
    size: () => entries.size,
  };
}
