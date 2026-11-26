// src/build/stageTree.mjs
/**
 * File-tree checks for `bun run build:binary`: what the staged client folder
 * holds (Bun embeds dotfiles but silently skips symlinks, so both are
 * refused), SHA-256 of a file, the `SHA256SUMS` text and human sizes.
 *
 * @module build/stageTree
 */
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

/** Files the staged client build must contain (pages + the copied Cesium engine). */
export const REQUIRED_STAGE_FILES = Object.freeze([
  'index.html', 'login.html', 'landing.html', 'admin.html', 'cesium/Cesium.js',
]);

/**
 * Walk `dir` without following links.
 *
 * @param {string} dir Staged client folder.
 * @returns {{ files: string[], dotfiles: string[], symlinks: string[] }} POSIX paths relative to `dir`, sorted.
 *   `dotfiles` lists every file or folder whose own name starts with `.`.
 */
export function auditStageTree(dir) {
  const files = [];
  const dotfiles = [];
  const symlinks = [];
  const walk = (relDir) => {
    let entries;
    try {
      entries = fs.readdirSync(path.join(dir, relDir), { withFileTypes: true });
    } catch (error) {
      throw new Error(`cannot read the staged folder ${path.join(dir, relDir)}: ${error.code || error.message}`, { cause: error });
    }
    for (const entry of entries) {
      const rel = relDir ? `${relDir}/${entry.name}` : entry.name;
      if (entry.name.startsWith('.')) dotfiles.push(rel);
      if (entry.isSymbolicLink()) symlinks.push(rel);
      else if (entry.isDirectory()) walk(rel);
      else if (entry.isFile()) files.push(rel);
    }
  };
  walk('');
  return { files: files.sort(), dotfiles: dotfiles.sort(), symlinks: symlinks.sort() };
}

/**
 * Why a staged tree cannot be embedded, or `[]` when it can.
 *
 * @param {{ files: string[], dotfiles: string[], symlinks: string[] }} audit From {@link auditStageTree}.
 * @returns {string[]} One message per problem, each naming the paths.
 */
export function stageTreeProblems(audit) {
  const problems = [];
  if (audit.dotfiles.length) problems.push(`dotfiles would be embedded: ${audit.dotfiles.join(', ')}`);
  if (audit.symlinks.length) problems.push(`symlinks would be skipped silently: ${audit.symlinks.join(', ')}`);
  const missing = REQUIRED_STAGE_FILES.filter((rel) => !audit.files.includes(rel));
  if (missing.length) problems.push(`required files are missing: ${missing.join(', ')}`);
  return problems;
}

/**
 * SHA-256 of a file, hex.
 * @param {string} file
 * @returns {Promise<string>}
 */
export function sha256OfFile(file) {
  return new Promise((resolve, reject) => {
    const hash = createHash('sha256');
    fs.createReadStream(file)
      .on('error', (error) => reject(new Error(`cannot hash ${file}: ${error.code || error.message}`, { cause: error })))
      .on('data', (chunk) => hash.update(chunk))
      .on('end', () => resolve(hash.digest('hex')));
  });
}

/**
 * `sha256sum`-compatible text: `<hex>  <path>` per line, sorted by path.
 * @param {Array<{ path: string, sha256: string }>} entries
 * @returns {string}
 */
export function sha256SumsText(entries) {
  return [...entries]
    .sort((a, b) => a.path.localeCompare(b.path))
    .map(({ path: rel, sha256 }) => `${sha256}  ${rel}\n`)
    .join('');
}

/**
 * A byte count as `123.4 MiB` (binary units, one decimal).
 * @param {number} bytes
 * @returns {string}
 */
export function formatBytes(bytes) {
  const units = ['B', 'KiB', 'MiB', 'GiB'];
  let value = Number(bytes);
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) { value /= 1024; unit += 1; }
  return unit === 0 ? `${value} B` : `${value.toFixed(1)} ${units[unit]}`;
}
