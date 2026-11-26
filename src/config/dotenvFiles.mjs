// src/config/dotenvFiles.mjs
/**
 * A Vite-free drop-in for Vite 6.4.3's `loadEnv(mode, envDir, prefixes)`, as
 * `loadCheckoutEnv` (src/config/dotenvPrecedence.mjs) uses it. The binary's
 * server must not import `vite` (it drags in native addons), but it has to read
 * the checkout's dotenv files exactly the way `bun run dev` does.
 *
 * What is mirrored from Vite (node_modules/vite/dist/node/chunks/dep-*.js):
 * - files `.env`, `.env.local`, `.env.<mode>`, `.env.<mode>.local`, later files
 *   winning; a missing path or a directory is skipped. `.env.local` is read in
 *   every mode (Vite 6.4.3 does not skip it for `test`); mode `local` throws.
 *   A leading UTF-8 BOM is ignored, as dotenv's `\s` does.
 * - `NODE_ENV` / `BROWSER` / `BROWSER_ARGS` from the files reach the output as
 *   `VITE_USER_NODE_ENV` / `BROWSER` / `BROWSER_ARGS` when the shell lacks them.
 * - Vite's patched dotenv-expand: `${VAR}`, `$VAR`, `${VAR:-default}`,
 *   `${VAR-default}`, `${VAR:+alt}`, `${VAR+alt}`, `\$` escapes, process.env
 *   winning both as a reference and as a non-empty shadow of a file key.
 * - prefix filtering (`''` = every key), then every matching `process.env` key
 *   is copied over the file values, so existing process env always wins — an
 *   empty shell value included (dotenvPrecedence.mjs handles that case).
 *
 * Deliberate differences (each asserted in dotenvFiles.test.mjs):
 * - `prefix` defaults to `''`, not Vite's `'VITE_'`.
 * - process.env is never written. Vite sets `VITE_USER_NODE_ENV` / `BROWSER` /
 *   `BROWSER_ARGS` on it as a side effect; here they only appear in the output.
 *   Through `loadCheckoutEnv` the end state of process.env is the same.
 * - Parsing is `node:util.parseEnv`, not dotenv 16's regex. Lines that need a
 *   dotenv-only form parse differently: text after a closing quote
 *   (`K="a" junk`) on Node and Bun; on Node only also `K: v` lines, `\"` inside
 *   double quotes and the `\r` escape. Plain, quoted, commented, empty, export,
 *   multiline and CRLF lines match.
 *
 * @module config/dotenvFiles
 */
import { readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { parseEnv } from 'node:util';

/** File keys Vite promotes into the env it overlays (file key → env key). */
const VITE_PROMOTED_KEYS = [['NODE_ENV', 'VITE_USER_NODE_ENV'], ['BROWSER', 'BROWSER'], ['BROWSER_ARGS', 'BROWSER_ARGS']];

/**
 * Dotenv file paths for a mode, in load order (later files win).
 *
 * @param {string} mode Vite mode, e.g. `development`.
 * @param {string} dir Directory holding the dotenv files.
 * @returns {string[]} Absolute or dir-relative paths.
 */
export function dotenvFilesForMode(mode, dir) {
  return ['.env', '.env.local', `.env.${mode}`, `.env.${mode}.local`].map((file) => path.join(dir, file));
}

/**
 * Reads and parses one dotenv file; missing paths and non-files yield `{}`.
 *
 * @param {string} filePath
 * @returns {Record<string, string>}
 */
function readDotenvFile(filePath) {
  let stat;
  try {
    stat = statSync(filePath, { throwIfNoEntry: false });
  } catch {
    // Parity: Vite's tryStatSync treats any unstattable path as an absent file.
    return {};
  }
  if (!stat?.isFile()) return {};
  try {
    // dotenv's line regex skips a UTF-8 BOM through `\s`; parseEnv would keep
    // it as part of the first key name.
    return parseEnv(readFileSync(filePath, 'utf8').replace(/^﻿/, ''));
  } catch (error) {
    throw new Error(`Failed to read dotenv file ${filePath}: ${error.message}`, { cause: error });
  }
}

/**
 * One value through Vite's patched dotenv-expand `expandValue` (ported line
 * for line, including its quirks: `split(null)` and the self-reference guard).
 *
 * @param {string} value Raw value.
 * @param {Record<string, string>} processEnv Shell env (wins over files).
 * @param {Record<string, string>} runningParsed File values expanded so far.
 * @returns {string}
 */
function expandValue(value, processEnv, runningParsed) {
  const env = { ...runningParsed, ...processEnv };
  const regex = /(?<!\\)\${([^{}]+)}|(?<!\\)\$([A-Za-z_][A-Za-z0-9_]*)/g;
  let result = value;
  let match;
  const seen = new Set();
  while ((match = regex.exec(result)) !== null) {
    seen.add(result);
    const [template, bracedExpression, unbracedExpression] = match;
    const expression = bracedExpression || unbracedExpression;
    const opMatch = expression.match(/(:\+|\+|:-|-)/);
    const splitter = opMatch ? opMatch[0] : null;
    const parts = expression.split(splitter);
    const key = parts.shift();
    let defaultValue;
    let resolved;
    if ([':+', '+'].includes(splitter)) {
      defaultValue = env[key] ? parts.join(splitter) : '';
      resolved = null;
    } else {
      defaultValue = parts.join(splitter);
      resolved = env[key];
    }
    if (resolved) {
      result = result.replace(template, seen.has(resolved) ? defaultValue : resolved);
    } else {
      result = result.replace(template, defaultValue);
    }
    if (result === runningParsed[key]) break;
    regex.lastIndex = 0;
  }
  return result;
}

/**
 * Expands every parsed value in place, in insertion order, as Vite's `expand$2`.
 *
 * @param {Record<string, string>} parsed Mutated in place.
 * @param {Record<string, string>} processEnv Shell env snapshot.
 */
function expandParsed(parsed, processEnv) {
  for (const key in parsed) {
    let value = parsed[key];
    if (processEnv[key] && processEnv[key] !== value) {
      value = processEnv[key];
    } else {
      value = expandValue(value, processEnv, parsed);
    }
    parsed[key] = value.replace(/\\\$/g, '$');
  }
}

/**
 * Loads a checkout's dotenv files plus the `process.env` overlay, returning
 * what Vite's `loadEnv(mode, dir, prefix)` returns. Reads `process.env`, never
 * writes it.
 *
 * @param {string} mode Vite mode; `local` is rejected exactly like Vite.
 * @param {string} dir Directory holding the dotenv files.
 * @param {string|string[]} [prefix=''] Key prefix(es) to keep; `''` keeps all.
 * @returns {Record<string, string>} Merged env (contains secrets — never log values).
 */
export function loadDotenvFiles(mode, dir, prefix = '') {
  if (mode === 'local') {
    throw new Error(
      '"local" cannot be used as a mode name because it conflicts with the .local postfix for .env files.',
    );
  }
  const prefixes = Array.isArray(prefix) ? prefix : [prefix];
  const parsed = Object.fromEntries(
    dotenvFilesForMode(mode, dir).flatMap((filePath) => Object.entries(readDotenvFile(filePath))),
  );
  const shellEnv = { ...process.env };
  for (const [fileKey, envKey] of VITE_PROMOTED_KEYS) {
    if (parsed[fileKey] && shellEnv[envKey] === undefined) shellEnv[envKey] = parsed[fileKey];
  }
  expandParsed(parsed, { ...shellEnv });
  const matches = (key) => prefixes.some((p) => key.startsWith(p));
  const env = {};
  for (const [key, value] of Object.entries(parsed)) {
    if (matches(key)) env[key] = value;
  }
  for (const key in shellEnv) {
    if (matches(key)) env[key] = shellEnv[key];
  }
  return env;
}
