// src/server/assetSource.mjs
/**
 * Where the standalone server reads the built client (`dist/`) from: the
 * files embedded in the Bun single-file binary (`--asset=dist`), or a `dist/`
 * directory on disk. Both expose the same small read-only interface, so
 * `staticAssetServer` does not care which one it serves.
 *
 * - `get(relPath)` resolves to `{ bytes, size, etag, type? }` or `null`.
 *   `relPath` is a URL path without the leading slash (`cesium/Cesium.js`);
 *   the caller has already refused traversal, this module refuses it again.
 * - `has(relPath)` resolves to a boolean without reading the file.
 * - The ETag is a strong content hash (sha256, hex, 128 bits), computed
 *   on first read and memoized. Embedded files carry no mtime (it is epoch 0
 *   in the binary), so a content hash is the only stable validator.
 *
 * @module server/assetSource
 */

import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';

/** Strong ETag of a byte string: quoted, 32 hex chars (128 bits of sha256; hex keeps `-` free for encoding suffixes). */
export function contentEtag(bytes) {
  return `"${createHash('sha256').update(bytes).digest('hex').slice(0, 32)}"`;
}

/** `relPath` without leading slashes, or null when it is empty or carries a NUL. */
function cleanRelPath(relPath) {
  const rel = String(relPath ?? '').replace(/^\/+/, '');
  return rel && !rel.includes('\0') ? rel : null;
}

/**
 * Assets embedded in the running Bun binary. The index is built once, from
 * the blob names (`dist/cesium/Cesium.js` → `cesium/Cesium.js`); blobs outside
 * `prefix` are not served.
 *
 * @param {object} [options]
 * @param {Iterable<Blob & {name: string}>} [options.embeddedFiles] Defaults to `Bun.embeddedFiles` (empty outside a binary).
 * @param {string} [options.prefix='dist/'] Blob-name prefix to strip.
 * @returns {{ get: (relPath: string) => Promise<object|null>, has: (relPath: string) => Promise<boolean>, size: number }}
 */
export function embeddedAssetSource({ embeddedFiles = globalThis.Bun?.embeddedFiles ?? [], prefix = 'dist/' } = {}) {
  const index = new Map();
  for (const blob of embeddedFiles) {
    const name = String(blob?.name ?? '');
    if (!name.startsWith(prefix) || name.length === prefix.length) continue;
    index.set(name.slice(prefix.length), { blob, etag: null });
  }

  return {
    size: index.size,
    async has(relPath) {
      const rel = cleanRelPath(relPath);
      return rel !== null && index.has(rel);
    },
    async get(relPath) {
      const rel = cleanRelPath(relPath);
      const entry = rel === null ? undefined : index.get(rel);
      if (!entry) return null;
      let bytes;
      try {
        bytes = new Uint8Array(await entry.blob.arrayBuffer());
      } catch (error) {
        throw new Error(`Failed to read embedded asset ${rel}: ${error?.message ?? error}`, { cause: error });
      }
      entry.etag ??= contentEtag(bytes);
      const asset = { bytes, size: bytes.byteLength, etag: entry.etag };
      if (entry.blob.type) asset.type = entry.blob.type;
      return asset;
    },
  };
}

/** ENOENT/ENOTDIR (and a name too long for the filesystem) mean "no such asset". */
function isMissing(error) {
  return error?.code === 'ENOENT' || error?.code === 'ENOTDIR' || error?.code === 'ENAMETOOLONG';
}

/**
 * Assets in a directory on disk. Every lookup is resolved through `realpath`
 * and must stay inside the (real) `distDir`, so neither `..` nor a symlink
 * pointing outside can reach another file. Only regular files are served.
 * The ETag is memoized per real path and invalidated when size or mtime change.
 *
 * @param {string} distDir Directory holding the built client.
 * @returns {{ get: (relPath: string) => Promise<object|null>, has: (relPath: string) => Promise<boolean> }}
 */
export function diskAssetSource(distDir) {
  if (!distDir) throw new TypeError('diskAssetSource: distDir is required');
  let rootPromise = null;
  const etags = new Map();

  const root = () => {
    rootPromise ??= fs.realpath(path.resolve(distDir)).catch((error) => {
      rootPromise = null;
      throw new Error(`Asset directory ${distDir} is not readable: ${error?.message ?? error}`, { cause: error });
    });
    return rootPromise;
  };

  /** Real path of `relPath` inside the root, or null (missing, outside, or not a file). */
  const resolveFile = async (relPath) => {
    const rel = cleanRelPath(relPath);
    if (rel === null) return null;
    const base = await root();
    const candidate = path.resolve(base, rel);
    if (candidate !== base && !candidate.startsWith(base + path.sep)) return null;
    let real;
    let stat;
    try {
      real = await fs.realpath(candidate);
      if (!real.startsWith(base + path.sep)) return null;
      stat = await fs.stat(real);
    } catch (error) {
      if (isMissing(error)) return null;
      throw new Error(`Failed to resolve asset ${rel}: ${error?.message ?? error}`, { cause: error });
    }
    return stat.isFile() ? { real, stat, rel } : null;
  };

  return {
    async has(relPath) {
      return (await resolveFile(relPath)) !== null;
    },
    async get(relPath) {
      const file = await resolveFile(relPath);
      if (!file) return null;
      let bytes;
      try {
        bytes = new Uint8Array(await fs.readFile(file.real));
      } catch (error) {
        if (isMissing(error)) return null;
        throw new Error(`Failed to read asset ${file.rel}: ${error?.message ?? error}`, { cause: error });
      }
      const stamp = `${file.stat.mtimeMs}:${bytes.byteLength}`;
      let memo = etags.get(file.real);
      if (!memo || memo.stamp !== stamp) {
        memo = { stamp, etag: contentEtag(bytes) };
        etags.set(file.real, memo);
      }
      return { bytes, size: bytes.byteLength, etag: memo.etag };
    },
  };
}
