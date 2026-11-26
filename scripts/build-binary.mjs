#!/usr/bin/env node
// scripts/build-binary.mjs — `bun run build:binary [--target …] [--keep-stage] [--skip-client-build]`
/**
 * Builds the EagleEye single-file binaries (plan/bun-binary-design.md, W9):
 *   1. the client, by Vite on Node, into dist-bin/.stage/dist (`GEV_CLIENT_ENV=runtime`,
 *      so no key value is baked in; the normal dist/ is never touched);
 *   2. refuses dotfiles/symlinks in the stage (Bun embeds the first, skips the second);
 *   3. secret-scans the stage against the checkout's dotenv files and process.env;
 *   4. per target: `bun build --compile`, ad-hoc codesign (darwin, on a Mac),
 *      a secret scan of the binary bytes, its size;
 *   5. writes dist-bin/SHA256SUMS and removes the stage unless --keep-stage.
 * Secret scans print key NAMES only.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

import { BINARY_OUT_DIR, binaryOutfile, compileArgs, parseBinaryTargets, targetPlatform } from '../src/build/binaryTargets.mjs';
import { collectSecretCandidates, scanBuffersForSecrets } from '../src/build/secretScan.mjs';
import { auditStageTree, formatBytes, sha256OfFile, sha256SumsText, stageTreeProblems } from '../src/build/stageTree.mjs';
import { loadDotenvFiles } from '../src/config/dotenvFiles.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const STAGE_DIR = path.posix.join(BINARY_OUT_DIR, '.stage');
const STAGE_DIST = path.posix.join(STAGE_DIR, 'dist');
const BUN = process.versions.bun ? process.execPath : 'bun';
const NODE = process.versions.bun ? 'node' : process.execPath; // Vite must run on Node
const OUTPUT_TAIL_LINES = 40;

const USAGE = `Usage: bun run build:binary [--target <name>[,<name>]] [--keep-stage] [--skip-client-build]
  --target             linux-x64 | darwin-x64 | darwin-arm64 | all | bun-<os>-<arch>[-baseline|-musl]
                       (repeatable; default all = bun-darwin-x64, bun-linux-x64, bun-darwin-arm64)
  --keep-stage         keep ${STAGE_DIST} (smoke:binary compares against it)
  --skip-client-build  reuse an existing ${STAGE_DIST}`;

const log = (message) => console.log(`[build:binary] ${message}`);
const seconds = (since) => `${((Date.now() - since) / 1000).toFixed(1)} s`;

/** Flags, with a bare `--` (from `bun run build:binary -- …`) dropped. */
function parseFlags(argv) {
  const args = argv.filter((arg) => arg !== '--');
  const { values } = parseArgs({
    args,
    strict: true,
    allowPositionals: false,
    options: {
      target: { type: 'string', multiple: true },
      'keep-stage': { type: 'boolean' },
      'skip-client-build': { type: 'boolean' },
      help: { type: 'boolean' },
    },
  });
  return { ...values, targets: parseBinaryTargets(args) };
}

/** Run a command in the checkout; output is shown only (its tail) when it fails. */
function run(label, command, args, { env = process.env } = {}) {
  const result = spawnSync(command, args, { cwd: ROOT, env, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (result.error) throw new Error(`${label}: cannot run ${command}: ${result.error.code || result.error.message}`, { cause: result.error });
  if (result.status !== 0) {
    const tail = `${result.stdout ?? ''}${result.stderr ?? ''}`.trimEnd().split('\n').slice(-OUTPUT_TAIL_LINES).join('\n');
    throw new Error(`${label} failed (exit ${result.status ?? result.signal}):\n${tail}`);
  }
  return result;
}

/** Secret candidates: the checkout's dotenv files (both modes) and this process's env. Values never printed. */
function secretCandidates() {
  return collectSecretCandidates([
    loadDotenvFiles('production', ROOT),
    loadDotenvFiles('development', ROOT),
    process.env,
  ]);
}

/** Fail naming the matching keys only. */
function assertNoSecrets(what, buffers, candidates) {
  const names = scanBuffersForSecrets(buffers, candidates);
  if (names.length) throw new Error(`${what} contains the value of: ${names.join(', ')} (names only; fix the build, do not ship)`);
  return `${candidates.length} candidate values, 0 found`;
}

function buildClient() {
  const started = Date.now();
  run('client build (vite)', NODE, ['node_modules/vite/bin/vite.js', 'build', '--outDir', STAGE_DIST, '--emptyOutDir'], {
    env: { ...process.env, GEV_CLIENT_ENV: 'runtime' },
  });
  log(`1/5 client built by Vite on Node → ${STAGE_DIST} (${seconds(started)})`);
}

function checkStage(candidates) {
  const stageAbs = path.join(ROOT, STAGE_DIST);
  const audit = auditStageTree(stageAbs);
  const problems = stageTreeProblems(audit);
  if (problems.length) throw new Error(`staged client ${STAGE_DIST} cannot be embedded:\n  ${problems.join('\n  ')}`);
  log(`2/5 stage clean: ${audit.files.length} files, no dotfiles or symlinks`);
  const buffers = audit.files.map((rel) => fs.readFileSync(path.join(stageAbs, rel)));
  log(`3/5 stage secret scan: ${assertNoSecrets(`staged client ${STAGE_DIST}`, buffers, candidates)}`);
}

/** Ad-hoc sign a darwin binary on a Mac (Bun's own signature is invalid after embedding), then verify it. */
function signDarwin(target, outfile) {
  if (targetPlatform(target).os !== 'darwin') return 'not signed (linux)';
  if (process.platform !== 'darwin') {
    console.warn(`[build:binary] WARNING: ${outfile} is NOT re-signed (no codesign on ${process.platform}); `
      + 'its signature is invalid until you run `codesign --force --sign -` on it on a Mac');
    return 'UNSIGNED (re-sign on a Mac)';
  }
  run(`codesign ${outfile}`, 'codesign', ['--force', '--sign', '-', outfile]);
  run(`codesign -v ${outfile}`, 'codesign', ['-v', outfile]);
  return 'ad-hoc signed, verified';
}

function compileTarget(target, candidates, step) {
  const started = Date.now();
  const outfile = binaryOutfile(target);
  fs.mkdirSync(path.join(ROOT, path.dirname(outfile)), { recursive: true });
  run(`bun build --compile --target=${target}`, BUN, compileArgs(target, { stageDistDir: STAGE_DIST }));
  const signature = signDarwin(target, outfile);
  const bytes = fs.readFileSync(path.join(ROOT, outfile));
  const scan = assertNoSecrets(`binary ${outfile}`, [bytes], candidates);
  log(`4/5 ${step} ${outfile}: ${formatBytes(bytes.length)}, ${signature}, secret scan ${scan} (${seconds(started)})`);
}

/** SHA256SUMS over every binary now in dist-bin (this run's and earlier ones). */
async function writeSums() {
  const outDir = path.join(ROOT, BINARY_OUT_DIR);
  const binaries = fs.readdirSync(outDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith('.'))
    .map((entry) => `${entry.name}/eagleeye`)
    .filter((rel) => fs.existsSync(path.join(outDir, rel)));
  const entries = await Promise.all(binaries.map(async (rel) => ({ path: rel, sha256: await sha256OfFile(path.join(outDir, rel)) })));
  fs.writeFileSync(path.join(outDir, 'SHA256SUMS'), sha256SumsText(entries));
  return entries;
}

async function main() {
  const flags = parseFlags(process.argv.slice(2));
  if (flags.help) { console.log(USAGE); return; }
  const started = Date.now();
  log(`targets: ${flags.targets.join(', ')}`);

  if (flags['skip-client-build']) {
    if (!fs.existsSync(path.join(ROOT, STAGE_DIST))) throw new Error(`--skip-client-build needs an existing ${STAGE_DIST}; build once with --keep-stage`);
    log(`1/5 client build skipped, reusing ${STAGE_DIST}`);
  } else {
    buildClient();
  }
  const candidates = secretCandidates();
  checkStage(candidates);

  flags.targets.forEach((target, index) => compileTarget(target, candidates, `[${index + 1}/${flags.targets.length}]`));

  const sums = await writeSums();
  if (flags['keep-stage']) {
    log(`5/5 ${BINARY_OUT_DIR}/SHA256SUMS (${sums.length} binaries); stage kept at ${STAGE_DIST}`);
  } else {
    fs.rmSync(path.join(ROOT, STAGE_DIR), { recursive: true, force: true });
    log(`5/5 ${BINARY_OUT_DIR}/SHA256SUMS (${sums.length} binaries); stage removed`);
  }
  for (const { path: rel, sha256 } of sums) log(`  ${sha256}  ${rel}`);
  log(`done in ${seconds(started)}`);
}

main().catch((error) => {
  console.error(`[build:binary] FAILED: ${error?.message ?? error}`);
  process.exit(1);
});
