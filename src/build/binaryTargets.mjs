// src/build/binaryTargets.mjs
/**
 * Which Bun compile targets `bun run build:binary` builds, where each binary
 * lands, and the exact `bun build --compile` argument list for one target.
 * Pure: no file system, no process state (plan/bun-binary-design.md, W9).
 *
 * @module build/binaryTargets
 */
import path from 'node:path';

/** The three targets `all` (and no `--target`) means, in build order. */
export const DEFAULT_TARGETS = Object.freeze(['bun-darwin-x64', 'bun-linux-x64', 'bun-darwin-arm64']);

/** Every full Bun target name accepted (`bun-<os>-<arch>[-baseline|-musl]`; no Windows: the outfile has no `.exe`). */
export const FULL_TARGETS = Object.freeze([
  'bun-darwin-x64',
  'bun-darwin-x64-baseline',
  'bun-darwin-arm64',
  'bun-linux-x64',
  'bun-linux-x64-baseline',
  'bun-linux-x64-musl',
  'bun-linux-arm64',
  'bun-linux-arm64-musl',
]);

/** Short names → full target names. */
const ALIASES = Object.freeze({
  'darwin-x64': ['bun-darwin-x64'],
  'linux-x64': ['bun-linux-x64'],
  'darwin-arm64': ['bun-darwin-arm64'],
  all: DEFAULT_TARGETS,
});

/** Directory every binary (and SHA256SUMS) is written under. */
export const BINARY_OUT_DIR = 'dist-bin';

/** The server bootstrap compiled into the binary. */
export const BINARY_ENTRY = 'src/server/binaryEntry.mjs';

/** Single-file assets keep only their basename, so this embeds as `ca/*.crt`. */
export const CA_ASSET_DIR = 'config/ca';

const TARGET_FLAG = '--target';

/** Every name `--target` accepts, for error messages. */
export function validTargetNames() {
  return [...Object.keys(ALIASES), ...FULL_TARGETS];
}

/** Full target names for one `--target` value (may be comma-separated); throws on an unknown name. */
function expandTargetValue(raw) {
  const names = String(raw).split(',').map((part) => part.trim()).filter(Boolean);
  if (names.length === 0) throw new Error(`${TARGET_FLAG} needs a value; valid: ${validTargetNames().join(', ')}`);
  return names.flatMap((name) => {
    if (ALIASES[name]) return ALIASES[name];
    if (FULL_TARGETS.includes(name)) return [name];
    throw new Error(`unknown ${TARGET_FLAG} "${name}"; valid: ${validTargetNames().join(', ')}`);
  });
}

/**
 * The targets named by `--target` flags in `argv` (`--target x`, `--target=x`,
 * repeatable, comma-separated), deduplicated in first-seen order. Other
 * arguments are ignored (the caller validates its own flags); no `--target`
 * at all means {@link DEFAULT_TARGETS}.
 *
 * @param {string[]} argv Command-line arguments (without node and the script).
 * @returns {string[]} Full Bun target names, e.g. `['bun-linux-x64']`.
 */
export function parseBinaryTargets(argv) {
  const values = [];
  for (let index = 0; index < argv.length; index += 1) {
    const arg = String(argv[index]);
    if (arg === TARGET_FLAG) {
      const next = argv[index + 1];
      if (next === undefined || String(next).startsWith('--')) {
        throw new Error(`${TARGET_FLAG} needs a value; valid: ${validTargetNames().join(', ')}`);
      }
      values.push(String(next));
      index += 1;
    } else if (arg.startsWith(`${TARGET_FLAG}=`)) {
      values.push(arg.slice(TARGET_FLAG.length + 1));
    }
  }
  const targets = values.length === 0 ? [...DEFAULT_TARGETS] : values.flatMap(expandTargetValue);
  return [...new Set(targets)];
}

/**
 * `{ os, arch }` of a full target name, e.g. `bun-darwin-arm64` → `{ os: 'darwin', arch: 'arm64' }`.
 * @param {string} target
 * @returns {{ os: string, arch: string }}
 */
export function targetPlatform(target) {
  const match = /^bun-(darwin|linux)-(x64|arm64)(?:-|$)/.exec(String(target));
  if (!match) throw new Error(`not a Bun compile target: "${target}"`);
  return { os: match[1], arch: match[2] };
}

/**
 * The full target that runs natively on a host, e.g. (`darwin`, `x64`) → `bun-darwin-x64`.
 * @param {string} platform `process.platform`.
 * @param {string} arch `process.arch`.
 * @returns {string|undefined} Undefined for a host no target runs on.
 */
export function hostTarget(platform, arch) {
  const name = `bun-${platform}-${arch}`;
  return FULL_TARGETS.includes(name) ? name : undefined;
}

/**
 * Where the binary for `target` is written, relative to the checkout.
 * @param {string} target Full Bun target name.
 * @returns {string} `dist-bin/<target>/eagleeye`.
 */
export function binaryOutfile(target) {
  targetPlatform(target);
  return path.posix.join(BINARY_OUT_DIR, target, 'eagleeye');
}

/**
 * The `bun` arguments that compile the binary for `target`, to run with the
 * checkout as cwd. The staged client folder must be named `dist`, because an
 * embedded folder keeps its own name (blobs are `dist/<relative path>`).
 *
 * @param {string} target Full Bun target name.
 * @param {{ stageDistDir: string }} options Staged client build, e.g. `dist-bin/.stage/dist`.
 * @returns {string[]} Arguments after `bun`.
 */
export function compileArgs(target, { stageDistDir } = {}) {
  if (typeof stageDistDir !== 'string' || stageDistDir === '') throw new TypeError('compileArgs: stageDistDir is required');
  if (path.basename(stageDistDir) !== 'dist') {
    throw new Error(`the staged client folder must be named "dist" (embedded names keep the folder name), got "${stageDistDir}"`);
  }
  return [
    'build', BINARY_ENTRY,
    '--compile',
    `--target=${target}`,
    `--asset=${stageDistDir}`,
    `--asset=${CA_ASSET_DIR}`,
    '--no-compile-autoload-dotenv',
    '--no-compile-autoload-bunfig',
    '--outfile', binaryOutfile(target),
  ];
}
