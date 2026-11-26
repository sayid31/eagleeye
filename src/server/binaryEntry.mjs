// src/server/binaryEntry.mjs
/**
 * Bootstrap of the EagleEye single-file binary (`bun build --compile`), also
 * runnable unbundled: `bun src/server/binaryEntry.mjs --root <dir>`.
 *
 * Order matters (plan/bun-binary-design.md):
 * 1. args → app root (`--root`, else `GEV_HOME`, else cwd) → `chdir` into it,
 *    because several server modules read `process.cwd()` at import time;
 * 2. boot provenance, BEFORE any dotenv file touches process.env;
 * 3. `<root>/.env*` (mode `GEV_MODE`, default `production`) into process.env,
 *    real shell values winning;
 * 4. the embedded intermediate CAs, the asset source, and only then the
 *    server itself (dynamic import). A compiled binary reports the version it
 *    was built from (`binaryEmbedded.mjs`).
 *
 * Static imports are node builtins and import-safe config modules only.
 * Deployment (pm2) passes `HOST=0.0.0.0 PORT=4005` in the env.
 *
 * @module server/binaryEntry
 */

import { parseArgs } from 'node:util';

import packageJson from '../../package.json' with { type: 'json' };
import { captureBootProvenance } from '../config/bootProvenance.mjs';
import { loadDotenvFiles } from '../config/dotenvFiles.mjs';
import { loadCheckoutEnv } from '../config/dotenvPrecedence.mjs';
import { binaryAppVersion, createAssetSource, embeddedFiles, hasEmbeddedDist, installEmbeddedCaTrust } from './binaryEmbedded.mjs';
import { resolveAppRoot } from './runtimeRoot.mjs';

const DEFAULT_PORT = 4173;
const DEFAULT_HOST = '127.0.0.1';

const USAGE = `Usage: eagleeye [--root <dir>] [--port <n>] [--host <addr>] [--version] [--help]

  --root <dir>   App root holding .env, .gev-data/, .gev-cache/ and logs/
                 (default: $GEV_HOME, else the current directory)
  --port <n>     TCP port (default: $PORT, else ${DEFAULT_PORT})
  --host <addr>  Bind address (default: $HOST, else ${DEFAULT_HOST});
                 0.0.0.0 or :: listens on every interface and accepts any Host header
  --version      Print the version and exit
  --help         Print this help and exit

Environment: GEV_MODE (dotenv mode, default production), GEV_ADMIN_KEYS=0
(hide /admin -> API Keys), GEV_ALLOWED_HOSTS (extra Host names).
Behind a proxy (pm2): HOST=0.0.0.0 PORT=4005 eagleeye --root /srv/eagleeye`;

/** Parsed command line; throws a usage error for unknown or malformed flags. */
function parseCommandLine(argv) {
  const { values } = parseArgs({
    args: argv,
    strict: true,
    allowPositionals: false,
    options: {
      root: { type: 'string' },
      port: { type: 'string' },
      host: { type: 'string' },
      version: { type: 'boolean' },
      help: { type: 'boolean' },
    },
  });
  return values;
}

/** First non-blank value, trimmed. */
const firstSet = (...values) => values.map((v) => String(v ?? '').trim()).find((v) => v !== '');

/** A TCP port from `--port` / `PORT`, else the default; throws on a non-port value. */
function resolvePort(flag, env) {
  const raw = firstSet(flag, env.PORT) ?? String(DEFAULT_PORT);
  const port = Number(raw);
  if (!/^\d+$/.test(raw) || port > 65535) throw new Error(`invalid port "${raw}" (use 0-65535)`);
  return port;
}

async function main() {
  const args = parseCommandLine(process.argv.slice(2));
  if (args.help) { console.log(USAGE); return; }
  const appRoot = resolveAppRoot({ argv: args.root === undefined ? [] : ['--root', args.root] });
  const blobs = embeddedFiles();
  const compiled = hasEmbeddedDist(blobs);
  const version = binaryAppVersion({ appRoot, compiled, bundledVersion: packageJson.version });
  if (args.version) { console.log(version); return; }

  try {
    process.chdir(appRoot);
  } catch (error) {
    throw new Error(`cannot enter the app root ${appRoot}: ${error.code || error.message}`, { cause: error });
  }
  const provenance = captureBootProvenance(process.env, { launcher: 'binary' });
  loadCheckoutEnv({ target: process.env, loadEnv: loadDotenvFiles, mode: process.env.GEV_MODE || 'production', dir: appRoot });

  await installEmbeddedCaTrust(blobs);
  const assetSource = await createAssetSource(appRoot, compiled);
  const port = resolvePort(args.port, process.env);
  const host = firstSet(args.host, process.env.HOST) ?? DEFAULT_HOST;

  const { startStandaloneServer } = await import('./standaloneServer.mjs');
  const app = await startStandaloneServer({ appRoot, port, host, env: process.env, provenance, assetSource, appVersion: version });
  console.log(`EagleEye listening on ${app.url} (root ${appRoot})`);

  let stopping = false;
  const stop = (signal) => {
    if (stopping) { process.exit(1); }
    stopping = true;
    console.log(`[eagleeye] ${signal} received; shutting down`);
    app.close().then(() => process.exit(0), (error) => {
      console.error(`[eagleeye] shutdown failed: ${error?.message ?? error}`);
      process.exit(1);
    });
  };
  process.on('SIGINT', () => stop('SIGINT'));
  process.on('SIGTERM', () => stop('SIGTERM'));
}

main().catch((error) => {
  console.error(`[eagleeye] failed to start: ${error?.message ?? error}`);
  console.error('[eagleeye] run with --help for usage');
  process.exit(1);
});
