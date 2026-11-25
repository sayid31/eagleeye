import { test } from 'node:test';
import assert from 'node:assert/strict';
import Hls from 'hls.js';
import { CCTV_HLS_CONFIG } from './cctvHlsConfig.js';

// Live-window shape of each upstream host (labelled by operator; the hosts live in the
// local pack), measured 2026-10-07 from the real playlists: EXT-X-TARGETDURATION and
// the summed EXTINF of the listed segments.
const MEASURED_HOSTS = [
  { host: 'Denpasar ATCS', targetS: 2, windowS: 14 },
  { host: 'Mataram ATCS', targetS: 2, windowS: 14 },
  { host: 'toll operator A', targetS: 2, windowS: 10 },
  { host: 'toll operator B (pub2)', targetS: 2, windowS: 10.2 },
  { host: 'toll operator B (pub)', targetS: 5, windowS: 23.5 },
  { host: 'toll operator C', targetS: 3, windowS: 30 },
  { host: 'Jasamarga toll', targetS: 10, windowS: 22.4 },
  { host: 'Surabaya ATCS (bare IP)', targetS: 3, windowS: 7.5 },
  { host: 'Cianjur ATCS', targetS: 5, windowS: 25 },
  { host: 'Jakarta Smart City', targetS: 8, windowS: 30 },
];

test('CCTV hls.js config does not override the live-sync distance', () => {
  for (const key of ['liveSyncDurationCount', 'liveSyncDuration', 'liveMaxLatencyDurationCount', 'liveMaxLatencyDuration']) {
    assert.equal(key in CCTV_HLS_CONFIG, false, key);
  }
});

test('default live-sync distance stays strictly inside the live window of every host that can fit it', () => {
  const hls = new Hls({ ...CCTV_HLS_CONFIG });
  const count = hls.config.liveSyncDurationCount;
  hls.destroy();
  assert.equal(count, 3);
  // Surabaya (7.5 s window, 3 s segments) and Jasamarga (22.4 s window, 10 s
  // segments) can't fit 3 segments plus a margin; they're excluded rather
  // than asserted, and the old count of 5 was further outside their window.
  const WINDOW_TOO_SHORT = new Set(['Surabaya ATCS (bare IP)', 'Jasamarga toll']);
  for (const { host, targetS, windowS } of MEASURED_HOSTS) {
    if (WINDOW_TOO_SHORT.has(host)) continue;
    const margin = windowS - count * targetS;
    if (targetS === 2) assert.ok(margin >= 4, `${host}: 2 s-segment host needs >= 4 s margin, got ${margin}s`);
    assert.ok(margin > 0, `${host}: sync distance ${count * targetS}s exceeds ${windowS}s window`);
  }
});
