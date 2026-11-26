// src/server/__fixtures__/standaloneFixture.mjs — a throwaway app root for the
// standalone server and binary entry tests: a test `.env` and a tiny `dist/`.
// Every value is a fixture (test-only) or random per run; never a real key.
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';

/** Cesium-sized stand-in (> 1 KiB, compressible). */
export const FIXTURE_CESIUM_JS = `export const rows = [${Array.from({ length: 300 }, (_, i) => `'row-${i}'`).join(',')}];\n`;

const page = (title) => `<!doctype html><html><head><title>${title}</title></head><body><main>${title}</main></body></html>\n`;

/** Fixture dist files (relative path → body). `.env` sits inside dist too and must never be served. */
export const FIXTURE_DIST = Object.freeze({
  'index.html': page('map'),
  'login.html': page('login'),
  'landing.html': page('landing'),
  'admin.html': page('admin'),
  'assets/app-abc123.js': 'export const app = 1;\n',
  'cesium/Cesium.js': FIXTURE_CESIUM_JS,
  '.env': 'CESIUM_ION_TOKEN=test-dist-dotenv-token\n', // test-only
});

/**
 * Write `<root>/.env` and `<root>/dist/*`.
 * @param {string} root Temp app root.
 * @param {{port: number, adminEmail?: string}} options
 * @returns {Record<string, string>} The env the `.env` holds (secret random per call).
 */
export function writeFixtureApp(root, { port, adminEmail = 'smoke-admin@example.invalid' }) {
  const env = {
    BETTER_AUTH_SECRET: randomBytes(24).toString('hex'), // 48 chars, random per run
    SUPER_ADMIN_EMAILS: adminEmail,
    BETTER_AUTH_URL: `http://127.0.0.1:${port}`,
    AUTH_DATABASE_FILE: path.join(root, '.gev-data', 'auth.db'),
    CESIUM_ION_TOKEN: 'test-cesium-ion-token', // test-only
  };
  fs.writeFileSync(path.join(root, '.env'), `${Object.entries(env).map(([k, v]) => `${k}=${v}`).join('\n')}\n`);
  for (const [rel, body] of Object.entries(FIXTURE_DIST)) {
    const file = path.join(root, 'dist', rel);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, body);
  }
  return env;
}

/** A TCP port that was free a moment ago on 127.0.0.1. */
export function freePort() {
  return new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });
}
