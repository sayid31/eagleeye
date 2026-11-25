/**
 * cctvLocalPack.mjs — reads the CCTV source packs that live outside git, one JSON array
 * per file under `.gev-data/cctv/` (gitignored, and denied by the dev server's `fs.deny`).
 * The repository ships this loader, never a camera URL list. Node-only; never bundled.
 */

import fs from 'node:fs';
import path from 'node:path';

/** Repo-relative directory that holds every local CCTV pack. */
export const CCTV_LOCAL_PACK_DIR = '.gev-data/cctv';

/**
 * Local packs the catalog can load. `envVar` overrides the file path (server-side only,
 * never exposed to the client bundle); `enabledVar` set to `0` switches the pack off.
 */
export const CCTV_LOCAL_PACKS = Object.freeze({
  indonesia: Object.freeze({
    label: 'Indonesia CCTV pack',
    fileName: 'indonesia_unofficial.json',
    envVar: 'CCTV_INDONESIA_UNOFFICIAL_FILE',
    enabledVar: 'CCTV_INDONESIA_UNOFFICIAL_ENABLED',
  }),
});

function packSpec(packId) {
  const spec = CCTV_LOCAL_PACKS[packId];
  if (!spec) throw new Error(`Unknown local CCTV pack "${packId}"`);
  return spec;
}

/**
 * Absolute path of a local pack: the env override when set, else `.gev-data/cctv/<file>`.
 * Relative paths resolve against `cwd` (the repo root the server is launched from).
 *
 * @param {string} packId - Key of CCTV_LOCAL_PACKS.
 * @param {{env?: object, cwd?: string}} [options]
 * @returns {string}
 */
export function resolveLocalPackPath(packId, { env = process.env, cwd = process.cwd() } = {}) {
  const spec = packSpec(packId);
  const configured = String(env[spec.envVar] ?? '').trim();
  const file = configured || path.join(CCTV_LOCAL_PACK_DIR, spec.fileName);
  return path.isAbsolute(file) ? file : path.resolve(cwd, file);
}

/**
 * Read one local pack. Never throws and never returns file contents in a message.
 *
 * @param {string} packId - Key of CCTV_LOCAL_PACKS.
 * @param {{env?: object, cwd?: string}} [options]
 * @returns {{packId: string, status: 'loaded'|'absent'|'invalid'|'disabled', file: string, rows: object[], reason?: string}}
 */
export function readLocalPack(packId, { env = process.env, cwd = process.cwd() } = {}) {
  const spec = packSpec(packId);
  const file = resolveLocalPackPath(packId, { env, cwd });
  const result = (status, rows = [], reason) => ({ packId, status, file, rows, ...(reason ? { reason } : {}) });
  if (String(env[spec.enabledVar] ?? '1').trim() === '0') return result('disabled');
  let raw;
  try {
    raw = fs.readFileSync(file, 'utf8');
  } catch (error) {
    if (error?.code === 'ENOENT') return result('absent');
    return result('invalid', [], `cannot be read (${error?.code || 'read error'})`);
  }
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    // The parser's own message quotes part of the file, so it is not passed on.
    return result('invalid', [], 'is not valid JSON');
  }
  if (!Array.isArray(parsed)) return result('invalid', [], 'is not a JSON array of cameras');
  return result('loaded', parsed);
}

function displayPath(file, cwd) {
  const relative = path.relative(cwd, file);
  return relative && !relative.startsWith('..') && !path.isAbsolute(relative) ? relative : file;
}

/**
 * One-line, contents-free status of a pack read, for the server log and `npm run doctor`.
 *
 * @param {ReturnType<typeof readLocalPack>} pack
 * @param {{cwd?: string}} [options]
 * @returns {string}
 */
export function describeLocalPack(pack, { cwd = process.cwd() } = {}) {
  const spec = packSpec(pack.packId);
  const where = `path ${displayPath(pack.file, cwd)}`;
  const count = pack.rows.length;
  if (pack.status === 'loaded') return `${spec.label}: installed (${count} camera${count === 1 ? '' : 's'}, ${where})`;
  if (pack.status === 'disabled') return `${spec.label}: disabled (${spec.enabledVar}=0)`;
  if (pack.status === 'absent') return `${spec.label}: not installed (${where})`;
  return `${spec.label}: not loaded, the file ${pack.reason} (${where})`;
}
