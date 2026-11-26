/**
 * runtimeRoot.mjs — where the app keeps its on-disk state at runtime.
 *
 * The app root holds `.env*`, `.gev-data/`, `.gev-cache/` and `logs/`. In the
 * dev server it is the checkout; in the Bun single-file binary module URLs
 * point into the embedded filesystem (`/$bunfs`), so nothing may be resolved
 * from `import.meta.url`. Instead the binary bootstrap resolves the root once
 * (`resolveAppRoot`) and `chdir`s into it, and every store resolves its
 * default path from the current working directory (`runtimeCacheDir`) at the
 * moment the store is created — see plan/bun-binary-design.md.
 */
import path from 'node:path';

const ROOT_FLAG = '--root';

/** Value of the last `--root <dir>` / `--root=<dir>` in argv, or undefined. */
function rootFlagValue(argv) {
  let value;
  for (let index = 0; index < argv.length; index += 1) {
    const arg = String(argv[index]);
    if (arg === ROOT_FLAG) {
      const next = argv[index + 1];
      if (next === undefined || String(next).trim() === '' || String(next).startsWith('--')) {
        throw new Error(`${ROOT_FLAG} needs a directory, e.g. ${ROOT_FLAG} /srv/eagleeye`);
      }
      value = String(next);
      index += 1;
    } else if (arg.startsWith(`${ROOT_FLAG}=`)) {
      const inline = arg.slice(ROOT_FLAG.length + 1);
      if (inline.trim() === '') throw new Error(`${ROOT_FLAG}= needs a directory, e.g. ${ROOT_FLAG}=/srv/eagleeye`);
      value = inline;
    }
  }
  return value;
}

/**
 * Resolve the app root: `--root <dir>` / `--root=<dir>` in argv (last one
 * wins), else a non-empty `GEV_HOME`, else `cwd`. Relative values resolve
 * against `cwd`; the result is an absolute, normalized path.
 *
 * @param {{env?: Record<string, string|undefined>, argv?: string[], cwd?: string}} [options]
 * @returns {string}
 * @throws {Error} when `--root` is given without a directory.
 */
export function resolveAppRoot({ env = process.env, argv = process.argv, cwd = process.cwd() } = {}) {
  const fromFlag = rootFlagValue(argv);
  const fromEnv = String(env.GEV_HOME ?? '').trim();
  return path.resolve(cwd, fromFlag ?? (fromEnv || '.'));
}

/**
 * Directory for runtime caches and stores: `<cwd>/.gev-cache` (absolute).
 * Call it when a path is needed, not at import time, so a later
 * `process.chdir` into the app root is honored.
 *
 * @param {{cwd?: string}} [options]
 * @returns {string}
 */
export function runtimeCacheDir({ cwd = process.cwd() } = {}) {
  return path.resolve(cwd, '.gev-cache');
}
