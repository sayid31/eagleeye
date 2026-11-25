// Host-agnostic shape/safety rules for the UNOFFICIAL Indonesia pack. The pack itself is a
// local, untracked file (.gev-data/cctv/), so the rules run on a fake-host fixture in every
// checkout and, additionally, on the installed local pack when one is present.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { isAllowedRelOrigin } from '../server/hlsManifestProxy.mjs';
import { seedCatalog } from './cctvCatalog.js';
import { cctvCameraName, cctvProviderDisplay } from './cctvProviderLabel.js';
import { normalizeSourceItem } from './cctvSourceNormalize.mjs';
import { toPublicSource } from './cctvProxyPayloads.mjs';
import { DEFAULT_CCTV_MAX_SOURCES } from './cctvSourceCatalog.mjs';
import { readLocalPack } from './cctvLocalPack.mjs';

const fixture = JSON.parse(readFileSync(new URL('./fixtures/cctv-indonesia-pack.sample.json', import.meta.url), 'utf8'));
const local = readLocalPack('indonesia', { env: { ...process.env, CCTV_INDONESIA_UNOFFICIAL_ENABLED: '1' } });
const skipLocal = local.status === 'loaded' ? false : `no local Indonesia pack installed (${local.status})`;

/** Room the merged catalog cap keeps for the Austin/Caltrans/TfL live packs. */
const LIVE_PACK_ALLOWANCE = 800;
const FEED_TYPES = new Set(['hls', 'flv', 'mjpeg']);
const TIER_RE = /\((APPROX\. LOCATION|CITY-LEVEL ONLY|SOURCE-PUBLISHED LOCATION) — Live — Unofficial\)$/;
const TIER_LICENSE_RE = {
  'APPROX. LOCATION': /APPROXIMATE LOCATION/,
  'CITY-LEVEL ONLY': /CITY-LEVEL LOCATION ONLY/,
  'SOURCE-PUBLISHED LOCATION': /SOURCE-PUBLISHED LOCATION/,
};
// Rows sit inside Indonesia's bounding box.
const LAT_RANGE = [-11.5, 6];
const LON_RANGE = [95, 141.5];

/**
 * Every rule a pack row must satisfy, as human-readable violations (empty = clean).
 * @param {object[]} rows - Raw pack rows.
 * @returns {string[]}
 */
function packViolations(rows) {
  const problems = [];
  const fail = (row, message) => problems.push(`${row?.id ?? '?'}: ${message}`);
  if (!rows.length) problems.push('pack is empty');
  if (new Set(rows.map((row) => row.id)).size !== rows.length) problems.push('duplicate ids');
  if (rows.length + LIVE_PACK_ALLOWANCE > DEFAULT_CCTV_MAX_SOURCES) problems.push(`pack of ${rows.length} leaves no room under the cap`);
  for (const row of rows) {
    if (!FEED_TYPES.has(row.feedType)) fail(row, `feedType ${row.feedType}`);
    if (row.sourceKind !== `unofficial-${row.feedType}-id`) fail(row, `sourceKind ${row.sourceKind}`);
    if (!/UNOFFICIAL SOURCE/.test(row.license) || !/CCTV_INDONESIA_UNOFFICIAL_ENABLED=0/.test(row.license)) fail(row, 'license lacks the unofficial/revocation text');
    if (!/^UNOFFICIAL/.test(row.provider)) fail(row, 'provider not marked UNOFFICIAL');
    if (!(row.lat > LAT_RANGE[0] && row.lat < LAT_RANGE[1] && row.lon > LON_RANGE[0] && row.lon < LON_RANGE[1])) fail(row, 'outside Indonesia');
    let url;
    try { url = new URL(row.url); } catch { fail(row, 'malformed url'); continue; }
    if (!/^https?:$/.test(url.protocol)) fail(row, `scheme ${url.protocol}`);
    // Plain http only where the origin is a bare IP that serves nothing else (fetched server-side, no mixed content).
    if (url.protocol === 'http:' && !/^\d{1,3}(\.\d{1,3}){3}$/.test(url.hostname)) fail(row, 'plain http on a named host');
    if (url.username || url.password) fail(row, 'credentials in url');
    if (!isAllowedRelOrigin(new URL('seg0.ts', row.url).href, row.url)) fail(row, 'own host rejected by the rel-origin guard');
    if (isAllowedRelOrigin('https://evil.example/seg0.ts', row.url)) fail(row, 'foreign host accepted by the rel-origin guard');
    for (const [field, value] of [['portalSession', row.portalSession?.bootstrapUrl], ['portalSession', row.portalSession?.referer],
      ['onDemand', row.onDemand?.controlUrl], ['pageToken', row.pageToken?.pageUrl]]) {
      if (value !== undefined && new URL(value).host !== url.host) fail(row, `${field} points at another host`);
    }
    const tier = row.name.match(TIER_RE)?.[1];
    // Provider and license name the tier in its short (APPROX. LOCATION) or long (APPROXIMATE LOCATION) form.
    const namesTier = (text) => text.includes(tier) || TIER_LICENSE_RE[tier].test(text);
    if (tier && !namesTier(row.provider)) fail(row, `tier ${tier} not repeated in the provider`);
    if (tier && !namesTier(row.license)) fail(row, `tier ${tier} not named in the license`);
    if (tier === 'SOURCE-PUBLISHED LOCATION' && !/publishes the coordinates/.test(row.license)) fail(row, 'published position without the license note');
    if (/UNOFFICIAL|Internal Demo/i.test(cctvProviderDisplay(row.provider))) fail(row, 'provider keeps its unofficial marking on screen');
    if (/Unofficial|— Live|LOCATION\)/i.test(cctvCameraName(row.name))) fail(row, 'camera name keeps the pack suffix on screen');
  }
  const liveCityIds = new Set(rows.map((row) => row.cityId));
  const staleSeeds = seedCatalog().filter((camera) => liveCityIds.has(camera.cityId)).map((camera) => camera.id);
  if (staleSeeds.length) problems.push(`seed cameras left in live cities: ${staleSeeds.join(', ')}`);
  return problems;
}

test('the fixture pack satisfies every pack rule', () => {
  assert.deepEqual(packViolations(fixture), []);
});

test('each rule catches the row that breaks it', () => {
  const [row] = fixture;
  const broken = (patch) => packViolations([{ ...row, ...patch }]);
  assert.match(broken({ feedType: 'rtsp' }).join('\n'), /feedType rtsp/);
  assert.match(broken({ license: 'free' }).join('\n'), /license lacks/);
  assert.match(broken({ lat: 40 }).join('\n'), /outside Indonesia/);
  assert.match(broken({ url: 'https://user:pw@cctv.example.test/a.m3u8' }).join('\n'), /credentials in url/);
  assert.match(broken({ url: 'http://cctv.example.test/a.m3u8' }).join('\n'), /plain http on a named host/);
  assert.match(broken({ portalSession: { bootstrapUrl: 'https://other.example.test/' } }).join('\n'), /portalSession points at another host/);
  assert.match(broken({ provider: 'UNOFFICIAL — X (Internal Demo Only)', name: 'Y (CITY-LEVEL ONLY — Live — Unofficial)' }).join('\n'), /tier CITY-LEVEL ONLY not repeated in the provider/);
  assert.match(packViolations([row, row]).join('\n'), /duplicate ids/);
  assert.match(packViolations([{ ...row, cityId: 'medan' }]).join('\n'), /seed cameras left in live cities: medan-/);
});

test('fixture rows normalize with their session/on-demand/page-token fields and the browser payload hides them', () => {
  for (const row of fixture) {
    const normalized = normalizeSourceItem(row);
    assert.equal(normalized.id, row.id);
    assert.equal(normalized.url, row.url);
    assert.deepEqual(normalized.portalSession, row.portalSession, row.id);
    assert.equal(normalized.onDemand?.controlUrl, row.onDemand?.controlUrl, row.id);
    assert.equal(normalized.pageToken?.pageUrl, row.pageToken?.pageUrl, row.id);
    const publicRow = JSON.stringify(toPublicSource(normalized));
    assert.doesNotMatch(publicRow, /example\.test/, `${row.id} leaks an upstream URL to the browser`);
  }
});

test('Indonesian cities without any live row keep their seed cameras', () => {
  const seededIds = new Set(seedCatalog().map((camera) => camera.cityId));
  for (const cityId of ['medan', 'makassar']) assert.ok(seededIds.has(cityId), cityId);
});

test('the installed local Indonesia pack satisfies every pack rule', { skip: skipLocal }, () => {
  assert.deepEqual(packViolations(local.rows), []);
});
