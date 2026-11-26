// src/build/secretScan.mjs
/**
 * Secret-value scan for the client bundle and the compiled binaries
 * (`bun run build:binary`, `bun run smoke:binary`): the build fails if any
 * configured secret value appears in the bytes it would ship.
 *
 * Results and errors carry key NAMES only — a value never leaves this module
 * (plan/bun-binary-design.md "Hard constraints").
 *
 * @module build/secretScan
 */

/** Names that are secrets whatever their suffix (the provider keys plus auth). */
export const KNOWN_SECRET_NAMES = Object.freeze([
  'BETTER_AUTH_SECRET',
  'GOOGLE_CLIENT_SECRET',
  'OPENSKY_CLIENT_ID',
  'OPENSKY_CLIENT_SECRET',
  'OPENSKY_USERNAME',
  'OPENSKY_PASSWORD',
  'CESIUM_ION_TOKEN',
  'OPENAI_API_KEY',
  'AISSTREAM_API_KEY',
  'TOMTOM_API_KEY',
  'FIRMS_MAP_KEY',
  'GOOGLE_MAPS_API_KEY',
  'LL2_API_TOKEN',
]);

/** Any `*_KEY`, `*_SECRET`, `*_TOKEN`, `*_PASSWORD` (and close relatives) is a secret name. */
const SECRET_NAME_PATTERN = /(?:^|_)(?:KEY|SECRET|TOKEN|PASSWORD|PASSWD|PASSPHRASE|CREDENTIALS?)$/;

const BOOLEAN_WORDS = new Set(['true', 'false', 'yes', 'no', 'on', 'off']);

/**
 * Whether `name` names a secret.
 * @param {string} name Env key.
 * @param {Iterable<string>} [extraNames] More exact names to treat as secret.
 * @returns {boolean}
 */
export function isSecretName(name, extraNames = []) {
  const key = String(name);
  return KNOWN_SECRET_NAMES.includes(key) || [...extraNames].includes(key) || SECRET_NAME_PATTERN.test(key.toUpperCase());
}

/** A parsed URL, or undefined when `value` is not an absolute URL. */
function parseUrl(value) {
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(value)) return undefined;
  try {
    return new URL(value);
  } catch {
    return undefined; // looks like a scheme but does not parse: treat as an opaque value
  }
}

/**
 * The searchable secret parts of one value: none for a value that is
 * obviously not secret (boolean, number, same-origin path, URL without
 * credentials), the URL password for a credentialed URL, else the value.
 */
function secretParts(value) {
  const text = String(value ?? '').trim();
  if (text === '' || BOOLEAN_WORDS.has(text.toLowerCase())) return [];
  if (/^[+-]?\d+(?:\.\d+)?$/.test(text)) return [];
  if (text.startsWith('/')) return [];
  const url = parseUrl(text);
  if (url) {
    if (!url.username && !url.password) return [];
    return [...new Set([text, url.password, decodedOrRaw(url.password)])].filter(Boolean);
  }
  return [text];
}

/** `decodeURIComponent(text)`, or `text` itself when it holds a stray `%` (URL keeps those as given). */
function decodedOrRaw(text) {
  try {
    return decodeURIComponent(text);
  } catch {
    return text; // not percent-encoded: the raw form is already the searchable one
  }
}

/**
 * Secret `{ name, value }` pairs from env-shaped objects: every secret-named
 * key whose value could be a secret and is at least `minLength` long.
 * Deduplicated by name + value; the result holds values, so never log it.
 *
 * @param {Array<Record<string, string|undefined>>} envObjects E.g. loaded dotenv files and `process.env`.
 * @param {{ minLength?: number, names?: Iterable<string> }} [options] `names`: extra exact secret names.
 * @returns {Array<{ name: string, value: string }>}
 */
export function collectSecretCandidates(envObjects, { minLength = 8, names = [] } = {}) {
  const extra = [...names];
  const seen = new Set();
  const candidates = [];
  for (const env of envObjects) {
    for (const [name, raw] of Object.entries(env ?? {})) {
      if (!isSecretName(name, extra)) continue;
      for (const value of secretParts(raw)) {
        const key = `${name}\u0000${value}`;
        if (value.length < minLength || seen.has(key)) continue;
        seen.add(key);
        candidates.push({ name, value });
      }
    }
  }
  return candidates;
}

/**
 * Names of the candidates whose value occurs in any buffer (sorted, unique).
 * A non-buffer input throws without echoing anything it was given.
 *
 * @param {Iterable<Uint8Array>} buffers Bytes to search (file contents).
 * @param {Array<{ name: string, value: string }>} candidates From {@link collectSecretCandidates}.
 * @returns {string[]} Matching key names — never values.
 */
export function scanBuffersForSecrets(buffers, candidates) {
  const needles = candidates.map(({ name, value }) => ({ name: String(name), bytes: Buffer.from(String(value), 'utf8') }));
  const found = new Set();
  let index = 0;
  for (const buffer of buffers) {
    if (!(buffer instanceof Uint8Array)) throw new TypeError(`scanBuffersForSecrets: input #${index} is not a Buffer/Uint8Array`);
    const haystack = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer.buffer, buffer.byteOffset, buffer.byteLength);
    for (const needle of needles) {
      if (needle.bytes.length > 0 && !found.has(needle.name) && haystack.includes(needle.bytes)) found.add(needle.name);
    }
    index += 1;
  }
  return [...found].sort();
}
