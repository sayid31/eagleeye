// src/server/binaryEmbedded.mjs
/**
 * What the binary bootstrap (`binaryEntry.mjs`) reads from the blobs a
 * compiled binary carries (`Bun.embeddedFiles`): whether it embeds `dist/`,
 * which version to report, the intermediate CAs and the asset source.
 *
 * Every function takes the blob list explicitly so it can be tested without
 * a compiled binary. Static imports stay import-safe (no app server code).
 *
 * @module server/binaryEmbedded
 */
import path from 'node:path';

import { readAppVersion } from '../config/bootProvenance.mjs';

/**
 * The embedded blobs; empty when not running as a compiled binary.
 * @returns {Array<{ name: string, text: () => Promise<string> }>}
 */
export const embeddedFiles = () => [...(globalThis.Bun?.embeddedFiles ?? [])];

/**
 * Whether the blobs include the client build (`--asset=<stage>/dist` names them `dist/…`).
 * @param {Array<{ name: string }>} files
 * @returns {boolean}
 */
export function hasEmbeddedDist(files) {
  return files.some((blob) => String(blob.name).startsWith('dist/'));
}

/**
 * The version to report. A compiled binary (embedded `dist/`) reports the
 * version it was built from: its app root may be a git checkout of another
 * version. Unbundled, the root's package.json wins, falling back to the
 * bundled version when the root has none.
 *
 * @param {object} options
 * @param {string} options.appRoot App root.
 * @param {boolean} options.compiled Whether an embedded `dist/` is present.
 * @param {string} options.bundledVersion package.json version the entry was built with.
 * @param {(root: string) => string|undefined} [options.readVersion] Reads `<root>/package.json` (tests).
 * @returns {string|undefined}
 */
export function binaryAppVersion({ appRoot, compiled, bundledVersion, readVersion = readAppVersion }) {
  if (compiled) return bundledVersion;
  try {
    return readVersion(appRoot);
  } catch (error) {
    // No package.json in the app root is normal for an unbundled run from a bare root; anything else is a real fault.
    if (error?.cause?.code === 'ENOENT') return bundledVersion;
    throw error;
  }
}

/**
 * Install the intermediate CAs embedded from `config/ca` (`ca/*.crt`).
 * @param {Array<{ name: string, text: () => Promise<string> }>} files
 * @returns {Promise<number>} How many were installed (0 unbundled: cctvProxy installs from `<root>/config/ca` then).
 */
export async function installEmbeddedCaTrust(files) {
  const blobs = files.filter((blob) => /^ca\/[^/]+\.crt$/.test(String(blob.name)));
  if (blobs.length === 0) return 0;
  const certificates = await Promise.all(blobs.map((blob) => blob.text()));
  const { installIntermediateCaTrust } = await import('./intermediateCaTrust.mjs');
  installIntermediateCaTrust({ certificates });
  return blobs.length;
}

/**
 * The embedded `dist/` when compiled, else `<root>/dist` on disk.
 * @param {string} appRoot
 * @param {boolean} compiled
 * @returns {Promise<{ get: Function }>}
 */
export async function createAssetSource(appRoot, compiled) {
  const { embeddedAssetSource, diskAssetSource } = await import('./assetSource.mjs');
  return compiled ? embeddedAssetSource() : diskAssetSource(path.join(appRoot, 'dist'));
}
