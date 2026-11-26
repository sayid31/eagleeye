// src/server/staticAssetServer.mjs
/**
 * The standalone server's static file middleware: exact files from an asset
 * source (`assetSource.mjs`), no directory index and no SPA fallback. Page
 * URLs are already rewritten to their html file by the login guard, and
 * anything this middleware refuses or cannot find goes to `next()`, so the
 * existing 404 policy answers.
 *
 * - GET and HEAD only (HEAD: the same headers, no body).
 * - Cache classes, MIME table and path rules live in `staticAssetPolicy.mjs`.
 * - Non-html files carry a strong content ETag and answer 304 on a matching
 *   If-None-Match. Html is `no-store`, carries no ETag, and gets the client
 *   env (`globalThis.__GEV_CLIENT_ENV__`) injected on every request, from the
 *   live env, because keys can change while the server runs.
 * - br or gzip for compressible files of at least 1 KiB, `Vary:
 *   Accept-Encoding`; compression runs on zlib's thread pool (never blocking
 *   the event loop), and its Promise is memoized per file and encoding, so
 *   concurrent first requests share one compression (html is compressed per
 *   request, since its body changes).
 *
 * @module server/staticAssetServer
 */

import zlib from 'node:zlib';

import { clientEnvPayload, injectClientEnv } from '../config/clientEnv.mjs';
import {
  cacheControlFor, contentTypeFor, etagMatches, isCompressible, isHtml,
  negotiateEncoding, representationEtag, requestAssetPath,
} from './staticAssetPolicy.mjs';

/**
 * Brotli quality for static files. The default (11) takes seconds on a
 * multi-MB bundle on the first request; 5 keeps most of the gain at a
 * fraction of the cost.
 */
export const BROTLI_QUALITY = 5;

/**
 * Async encoders (zlib's thread pool), so a multi-MB first request never
 * blocks the event loop. `zlib.<fn>` is looked up per call, not bound at
 * import, so tests can count calls.
 */
const ENCODERS = {
  br: (bytes, done) => zlib.brotliCompress(bytes, {
    params: {
      [zlib.constants.BROTLI_PARAM_QUALITY]: BROTLI_QUALITY,
      [zlib.constants.BROTLI_PARAM_SIZE_HINT]: bytes.byteLength,
    },
  }, done),
  gzip: (bytes, done) => zlib.gzip(bytes, done),
};

/** Compress `bytes` with `encoding` off the event loop, with the asset path in any error. */
function encode(bytes, encoding, relPath) {
  return new Promise((resolve, reject) => {
    ENCODERS[encoding](bytes, (error, out) => {
      if (error) reject(new Error(`Failed to ${encoding}-compress ${relPath}: ${error?.message ?? error}`, { cause: error }));
      else resolve(out);
    });
  });
}

/** Html with the client env for this page injected, as bytes. */
function renderHtml(bytes, relPath, env) {
  const page = relPath.slice(relPath.lastIndexOf('/') + 1);
  const html = new TextDecoder().decode(bytes);
  return new TextEncoder().encode(injectClientEnv(html, clientEnvPayload(env, { page })));
}

/**
 * Create the static asset middleware.
 *
 * @param {object} options
 * @param {{ get: (relPath: string) => Promise<{bytes: Uint8Array, size: number, etag: string, type?: string}|null> }} options.source
 * @param {Record<string, string|undefined>} [options.env=process.env] Live env read for each html page.
 * @param {boolean} [options.compress=true] Offer br/gzip.
 * @returns {(req: import('node:http').IncomingMessage, res: import('node:http').ServerResponse, next: (err?: unknown) => void) => Promise<void>}
 */
export function staticAssetServer({ source, env = process.env, compress = true } = {}) {
  if (!source || typeof source.get !== 'function') throw new TypeError('staticAssetServer: source.get is required');
  const compressed = new Map();

  /**
   * Memoized compression of one file version. The Promise itself is memoized,
   * so concurrent first requests share one compression; a failed one is
   * forgotten so the next request retries.
   */
  const memoized = (relPath, asset, encoding) => {
    let entry = compressed.get(relPath);
    if (!entry || entry.etag !== asset.etag) {
      entry = { etag: asset.etag };
      compressed.set(relPath, entry);
    }
    if (!entry[encoding]) {
      const pending = encode(asset.bytes, encoding, relPath);
      entry[encoding] = pending;
      pending.catch(() => { if (entry[encoding] === pending) delete entry[encoding]; });
    }
    return entry[encoding];
  };

  /** Answer one request, or hand it on; throws (with the path) on read/render/compress failure. */
  const respond = async (req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') { next(); return; }
    const relPath = requestAssetPath(req.url);
    if (relPath === null) { next(); return; }

    const asset = await source.get(relPath);
    if (!asset) { next(); return; }

    const html = isHtml(relPath);
    const body = html ? renderHtml(asset.bytes, relPath, env) : asset.bytes;
    const candidate = compress && isCompressible(relPath, body.byteLength);
    const encoding = candidate ? negotiateEncoding(req.headers['accept-encoding']) : 'identity';

    res.setHeader('Content-Type', contentTypeFor(relPath, asset.type));
    res.setHeader('Cache-Control', cacheControlFor(relPath));
    if (candidate) res.setHeader('Vary', 'Accept-Encoding');
    if (!html) {
      res.setHeader('ETag', representationEtag(asset.etag, encoding));
      if (etagMatches(req.headers['if-none-match'], asset.etag)) {
        res.statusCode = 304;
        res.end();
        return;
      }
    }

    let payload = body;
    if (encoding !== 'identity') {
      payload = await (html ? encode(body, encoding, relPath) : memoized(relPath, asset, encoding));
      res.setHeader('Content-Encoding', encoding);
    }
    res.statusCode = 200;
    res.setHeader('Content-Length', String(payload.byteLength));
    res.end(req.method === 'HEAD' ? undefined : payload);
  };

  return function serveStaticAsset(req, res, next) {
    return respond(req, res, next).catch((error) => {
      const pathOnly = String(req.url ?? '').split(/[?#]/)[0];
      next(new Error(`Static asset ${pathOnly} failed: ${error?.message ?? error}`, { cause: error }));
    });
  };
}
