// Name of a CCTV cluster pin: the region/city/corridor most of its cameras share, never one camera's
// own name. Pure.

import { cctvGroupKey } from './cctvGrouping.js';

const GRID_FALLBACK_LABEL = 'Other';

function cameraName(camera) {
  return String(camera?.name ?? '').trim();
}

/**
 * Label for a cluster pin. One camera: its name. Several: the most frequent group label among the
 * members (ties: the leader's group, then alphabetical). A label that equals a member's camera name,
 * or the anonymous grid fallback, is not a region name and is skipped; with none left the result is ''
 * (count badge only).
 * @param {Array<object>} cameras Cluster members.
 * @param {object} leader Leader camera (one of `cameras`).
 * @returns {string}
 */
export function clusterNameLabel(cameras, leader) {
  if (cameras.length <= 1) return cameraName(leader || cameras[0]);
  const names = new Set(cameras.map((camera) => cameraName(camera).toLowerCase()));
  const tally = new Map();
  for (const camera of cameras) {
    const { key, label } = cctvGroupKey(camera);
    if (label === GRID_FALLBACK_LABEL || names.has(label.toLowerCase())) continue;
    const entry = tally.get(key) || { label, n: 0 };
    entry.n += 1;
    tally.set(key, entry);
  }
  const leaderKey = cctvGroupKey(leader).key;
  const ranked = [...tally.entries()].sort(([ka, a], [kb, b]) => (
    b.n - a.n || (kb === leaderKey) - (ka === leaderKey) || a.label.localeCompare(b.label)
  ));
  return ranked.length ? ranked[0][1].label : '';
}
