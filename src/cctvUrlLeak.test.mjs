// Repository guard: camera URL lists stay out of git (they live in .gev-data/cctv/, see
// DATA_SOURCES.md). Fails when any tracked text file except package-lock.json (and this file) carries a
// camera-stream-like URL on a real host, or names an Indonesian CCTV/ATCS host.
//
// Rule (threshold N = 0 for both):
//   1. stream-like URL: http(s)://<host>/<path> whose path holds .m3u8, .mjpg/.mjpeg, .flv,
//      ZoneMinder nph-zms, or a /snapshot or /mjpg/ segment, on a host that is not a
//      placeholder (example/test/invalid TLDs, example.com/org/net, localhost, loopback,
//      the RFC 5737 documentation ranges 192.0.2/198.51.100/203.0.113, dot-less test
//      names such as `h` or `host`).
//   2. a hostname under .go.id / .co.id / .or.id whose labels contain cctv, atcs, stream,
//      live, hls or cam — the shape of the government/toll portals the local pack draws from.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readLocalPack } from './data/cctvLocalPack.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// This file is skipped too: its rule samples are made-up hosts on purpose (.xx / .go.id shapes).
const EXCLUDED_FILES = new Set(['package-lock.json', 'src/cctvUrlLeak.test.mjs']);

const STREAM_URL_RE = /https?:\/\/([A-Za-z0-9.-]+|\[[0-9a-fA-F:]+\])(?::\d+)?(\/[^\s"'`<>)\]\\]*)/g;
const STREAM_PATH_RE = /\.m3u8\b|\.mjpe?g\b|\.flv\b|nph-zms|\/snapshot\b|\/mjpg\//i;
const PLACEHOLDER_HOST_RE = /(^|\.)(example|test|invalid|localhost)$|^example\.(com|org|net)$|(^|\.)example\.(com|org|net)$|^127\.\d+\.\d+\.\d+$|^(192\.0\.2|198\.51\.100|203\.0\.113)\.\d+$|^\[::1\]$|^[^.]+$/i;
const PORTAL_HOST_RE = /\b(?:[a-z0-9-]+\.)*[a-z0-9-]*(?:cctv|atcs|stream|live|hls|cam)[a-z0-9-]*(?:\.[a-z0-9-]+)*\.(?:go|co|or)\.id\b/gi;

/**
 * Camera-URL findings in one file's text (empty when clean).
 * @param {string} text
 * @returns {string[]}
 */
function cameraUrlFindings(text) {
  const findings = [];
  for (const match of text.matchAll(STREAM_URL_RE)) {
    const [url, host, urlPath] = match;
    if (STREAM_PATH_RE.test(urlPath) && !PLACEHOLDER_HOST_RE.test(host)) findings.push(url);
  }
  for (const [host] of text.matchAll(PORTAL_HOST_RE)) findings.push(host);
  return findings;
}

function trackedFiles() {
  const result = spawnSync('git', ['ls-files', '-z'], { cwd: ROOT, encoding: 'utf8' });
  if (result.status !== 0) return null;
  return result.stdout.split('\0').filter(Boolean);
}

const files = trackedFiles();

test('the rule flags real-looking camera URLs and leaves placeholders alone', () => {
  assert.deepEqual(cameraUrlFindings('see https://cams.city.gov.xx/live/cam1/index.m3u8 now'), ['https://cams.city.gov.xx/live/cam1/index.m3u8']);
  assert.equal(cameraUrlFindings('http://10.1.2.3:5000/hls/cctv_1/stream.m3u8').length, 1);
  assert.equal(cameraUrlFindings('https://cam.city.xx/zm/cgi-bin/nph-zms?monitor=1').length, 1);
  assert.equal(cameraUrlFindings('https://traffic.city.xx/camera/Agas.flv').length, 1);
  assert.equal(cameraUrlFindings('portal at atcs.somekota.go.id and cctv-x.sometoll.co.id').length, 2);
  for (const clean of [
    'https://cctv-alpha.example.test/stream/a/index.m3u8',
    'https://host.example/secret.m3u8',
    'https://example.com/index.m3u8',
    'https://h/x.m3u8',
    'http://192.0.2.6:5000/hls/cctv_6/stream.m3u8',
    'http://localhost:4173/api/cctv/media/cam-1',
    'https://github.com/video-dev/hls.js/issues/7827',
    'https://img.youtube.com/vi/abc/maxresdefault.jpg',
    'https://smartcity.jakarta.go.id/',
  ]) assert.deepEqual(cameraUrlFindings(clean), [], clean);
});

/** Yield [path, text] for every tracked text file this guard covers. */
function* trackedTexts() {
  for (const file of files) {
    if (EXCLUDED_FILES.has(file)) continue;
    let text;
    try {
      text = readFileSync(path.join(ROOT, file), 'utf8');
    } catch (error) {
      // A tracked file deleted in the working tree is not content this check can leak.
      if (error.code === 'ENOENT') continue;
      throw new Error(`Failed to read tracked file ${file}: ${error.message}`);
    }
    if (!text.includes('\0')) yield [file, text];
  }
}

test('no tracked file carries a camera stream URL or a CCTV portal host', { skip: files ? false : 'not a git checkout' }, () => {
  const offenders = [];
  for (const [file, text] of trackedTexts()) {
    const findings = cameraUrlFindings(text);
    if (findings.length) offenders.push(`${file}: ${findings.length} (first: ${findings[0]})`);
  }
  assert.deepEqual(offenders, [], 'camera URLs belong in the local pack (.gev-data/cctv/), not in git');
});

// Exhaustive local check: with the pack installed, no tracked file may name any host it uses.
const localPack = readLocalPack('indonesia', { env: { ...process.env, CCTV_INDONESIA_UNOFFICIAL_ENABLED: '1' }, cwd: ROOT });
const skipLocal = !files ? 'not a git checkout' : localPack.status === 'loaded' ? false : `no local Indonesia pack installed (${localPack.status})`;

/** Every hostname a pack's rows send the proxy to. */
function packHosts(rows) {
  const hosts = new Set();
  for (const row of rows) {
    for (const value of [row.url, row.portalSession?.bootstrapUrl, row.portalSession?.referer, row.onDemand?.controlUrl, row.pageToken?.pageUrl]) {
      if (typeof value === 'string' && URL.canParse(value)) hosts.add(new URL(value).hostname);
    }
  }
  return hosts;
}

/** One regex matching any of `hosts` as a whole hostname. */
function hostPattern(hosts) {
  const escaped = [...hosts].sort((a, b) => b.length - a.length).map((host) => host.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  return new RegExp(`(?<![A-Za-z0-9.-])(?:${escaped.join('|')})(?![A-Za-z0-9-])`, 'g');
}

test('no tracked file names a host from the installed local Indonesia pack', { skip: skipLocal }, () => {
  const hostRe = hostPattern(packHosts(localPack.rows));
  const offenders = [];
  for (const [file, text] of trackedTexts()) {
    const count = text.match(hostRe)?.length || 0;
    // The count, never the host: this message must not leak what it guards.
    if (count) offenders.push(`${file}: ${count} pack host mention(s)`);
  }
  assert.deepEqual(offenders, []);
});

const DIST = path.join(ROOT, 'dist');

test('the built bundle (dist/) carries no pack host: the list is server-side only', { skip: existsSync(DIST) ? false : 'no dist/ (run bun run build first)' }, () => {
  const fixture = JSON.parse(readFileSync(path.join(ROOT, 'src/data/fixtures/cctv-indonesia-pack.sample.json'), 'utf8'));
  const hosts = new Set([...packHosts(fixture), ...(localPack.status === 'loaded' ? packHosts(localPack.rows) : [])]);
  const hostRe = hostPattern(hosts);
  const offenders = [];
  for (const entry of readdirSync(DIST, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile() || !/\.(html|js|css|json|map|txt|svg)$/.test(entry.name)) continue;
    const file = path.join(entry.parentPath, entry.name);
    const count = readFileSync(file, 'utf8').match(hostRe)?.length || 0;
    if (count) offenders.push(`${path.relative(ROOT, file)}: ${count} pack host mention(s)`);
  }
  assert.deepEqual(offenders, []);
  assert.equal(existsSync(path.join(DIST, '.gev-data')), false);
});
