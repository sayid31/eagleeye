// src/server/staticAssetPolicy.mjs
/**
 * Pure rules for the standalone static server (`staticAssetServer.mjs`):
 * request-path normalization, the MIME table, cache classes, which files are
 * compressed, Accept-Encoding negotiation and If-None-Match matching.
 *
 * @module server/staticAssetPolicy
 */

/** Explicit MIME table; anything else is `application/octet-stream`. */
export const MIME_TYPES = Object.freeze({
  js: 'text/javascript; charset=utf-8',
  mjs: 'text/javascript; charset=utf-8',
  css: 'text/css; charset=utf-8',
  html: 'text/html; charset=utf-8',
  json: 'application/json; charset=utf-8',
  map: 'application/json; charset=utf-8',
  svg: 'image/svg+xml',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  ico: 'image/x-icon',
  glb: 'model/gltf-binary',
  wasm: 'application/wasm',
  woff2: 'font/woff2',
  woff: 'font/woff',
  ttf: 'font/ttf',
  geojsonl: 'application/x-ndjson; charset=utf-8',
  xml: 'application/xml; charset=utf-8',
  txt: 'text/plain; charset=utf-8',
  md: 'text/markdown; charset=utf-8',
});

export const FALLBACK_MIME = 'application/octet-stream';

/** Extensions worth compressing (text-like, plus wasm). */
const COMPRESSIBLE = new Set(['js', 'mjs', 'css', 'html', 'json', 'map', 'svg', 'xml', 'txt', 'md', 'wasm', 'geojsonl']);

/** Bodies below this size are sent as-is; compression framing would not pay off. */
export const MIN_COMPRESS_BYTES = 1024;

export const CACHE_IMMUTABLE = 'public, max-age=31536000, immutable';
export const CACHE_REVALIDATE = 'public, max-age=3600';
export const CACHE_NO_STORE = 'no-store';

/** Lower-case extension of the last path segment ('' when there is none). */
export function extensionOf(relPath) {
  const base = relPath.slice(relPath.lastIndexOf('/') + 1);
  const dot = base.lastIndexOf('.');
  return dot > 0 ? base.slice(dot + 1).toLowerCase() : '';
}

/**
 * The relative file path a request URL names, or null when it must not be
 * served (the caller then hands the request on). The query and fragment are
 * dropped; the path is percent-decoded exactly once. Refused: an encoded `/`
 * or `\`, any backslash, NUL, malformed escapes, empty segments (`//`, a
 * trailing `/`), `..`, and any segment starting with `.` (dotfiles).
 *
 * @param {string} url `req.url`.
 * @returns {string|null} e.g. `cesium/Cesium.js`.
 */
export function requestAssetPath(url) {
  const raw = String(url ?? '');
  const cut = raw.search(/[?#]/);
  const encoded = cut === -1 ? raw : raw.slice(0, cut);
  if (!encoded.startsWith('/') || /%(2f|5c)/i.test(encoded) || encoded.includes('\\')) return null;
  let decoded;
  try {
    decoded = decodeURIComponent(encoded);
  } catch {
    return null; // malformed escape: refuse, the 404 policy answers
  }
  if (decoded.includes('\0') || decoded.includes('\\')) return null;
  const segments = decoded.slice(1).split('/');
  if (segments.some((segment) => segment === '' || segment.startsWith('.'))) return null;
  return segments.join('/');
}

/** Content-Type for a path: the explicit table, else the source's type, else octet-stream. */
export function contentTypeFor(relPath, sourceType) {
  return MIME_TYPES[extensionOf(relPath)] ?? (sourceType || FALLBACK_MIME);
}

/** Html pages: no-store, no ETag, env injected per request. */
export function isHtml(relPath) {
  return extensionOf(relPath) === 'html';
}

/** Cache-Control for a path: `assets/*` immutable, html no-store, everything else 1 h + ETag. */
export function cacheControlFor(relPath) {
  if (isHtml(relPath)) return CACHE_NO_STORE;
  if (relPath.startsWith('assets/')) return CACHE_IMMUTABLE;
  return CACHE_REVALIDATE;
}

/** Whether a body of `size` bytes at `relPath` is a compression candidate. */
export function isCompressible(relPath, size) {
  return COMPRESSIBLE.has(extensionOf(relPath)) && size >= MIN_COMPRESS_BYTES;
}

/**
 * Pick the response encoding: br, else gzip (also for `*`), else identity.
 * A coding with `q=0` is refused.
 *
 * @param {string|string[]|undefined} acceptEncoding
 * @returns {'br'|'gzip'|'identity'}
 */
export function negotiateEncoding(acceptEncoding) {
  const header = Array.isArray(acceptEncoding) ? acceptEncoding.join(',') : String(acceptEncoding ?? '');
  const accepted = new Set();
  for (const part of header.split(',')) {
    const [token, ...params] = part.trim().toLowerCase().split(';');
    const q = params.map((p) => p.trim()).find((p) => p.startsWith('q='));
    if (q && !(Number(q.slice(2)) > 0)) continue;
    accepted.add(token.trim());
  }
  if (accepted.has('br')) return 'br';
  if (accepted.has('gzip') || accepted.has('*')) return 'gzip';
  return 'identity';
}

/** ETag of one encoded representation: `"hash"` → `"hash-br"`. */
export function representationEtag(etag, encoding) {
  return encoding === 'identity' ? etag : `${etag.slice(0, -1)}-${encoding}"`;
}

/**
 * Whether If-None-Match matches the content ETag: `*`, or any listed tag
 * (weak or strong, any encoding suffix) naming the same content hash.
 *
 * @param {string|undefined} ifNoneMatch
 * @param {string} etag Content ETag (`"hash"`).
 * @returns {boolean}
 */
export function etagMatches(ifNoneMatch, etag) {
  if (!ifNoneMatch) return false;
  const want = etag.slice(1, -1);
  return String(ifNoneMatch).split(',').some((raw) => {
    const tag = raw.trim();
    if (tag === '*') return true;
    const opaque = tag.replace(/^W\//, '').replace(/^"|"$/g, '').replace(/-(br|gzip)$/, '');
    return opaque === want;
  });
}
