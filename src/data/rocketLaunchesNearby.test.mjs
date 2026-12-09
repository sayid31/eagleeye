import assert from 'node:assert/strict';
import test from 'node:test';
import { MISSION_CARD_TIER_GAP_PX, nearbyMissionEntries, spreadMissionCards } from './rocketLaunchesNearby.js';

const launches = [
  { id: 'a', lat: 28.5, lon: -80.6 },
  { id: 'b', lat: 28.6, lon: -80.5 },
  { id: 'c', lat: 34.7, lon: -120.6 },
  { id: 'd', lat: 28.5, lon: -80.6 },
  { id: 'e', lat: 5.2, lon: -52.8 },
];

test('nearbyMissionEntries lists the closest other missions first with their roster index', () => {
  const rows = nearbyMissionEntries(launches, 'a');
  assert.deepEqual(rows.map((row) => row.launch.id), ['d', 'b', 'c', 'e']);
  assert.deepEqual(rows.map((row) => row.index), [3, 1, 2, 4]);
  assert.equal(rows[0].distanceKm, 0);
  assert.ok(rows[1].distanceKm > 10 && rows[1].distanceKm < 20);
});

test('nearbyMissionEntries honours the limit and never lists the selection', () => {
  const rows = nearbyMissionEntries(launches, 'a', 2);
  assert.equal(rows.length, 2);
  assert.ok(rows.every((row) => row.launch.id !== 'a'));
});

test('nearbyMissionEntries is empty without a usable selection', () => {
  assert.deepEqual(nearbyMissionEntries(launches, null), []);
  assert.deepEqual(nearbyMissionEntries(launches, 'missing'), []);
  assert.deepEqual(nearbyMissionEntries([{ id: 'x', lat: NaN, lon: 0 }], 'x'), []);
});

test('spreadMissionCards gives consecutive cards different sides and widens later tiers', () => {
  const cards = spreadMissionCards(Array.from({ length: 6 }, (_, i) => ({ id: `c${i}`, gapPx: 8, verticalOnly: true })));
  assert.deepEqual(cards.map((card) => card.placement), ['above', 'below', 'right', 'left', 'above', 'below']);
  assert.equal(cards[0].gapPx, 8);
  assert.equal(cards[4].gapPx, 8 + MISSION_CARD_TIER_GAP_PX);
  assert.ok(cards.every((card) => card.verticalOnly === false));
});

test('spreadMissionCards does not mutate its input', () => {
  const input = [{ id: 'x', placement: 'above', gapPx: 8, verticalOnly: true }];
  spreadMissionCards(input);
  assert.equal(input[0].verticalOnly, true);
});

test('map click opens the mission context and the panel lists nearby missions', async () => {
  const { readFileSync } = await import('node:fs');
  const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
  const lifecycle = read('./rocketLaunchesLifecycle.js');
  assert.match(lifecycle, /setSelectedMission\(launchId\);\s*globalThis\.dispatchEvent\?\.\(new CustomEvent\(MISSION_MAP_SELECT_EVENT/);
  assert.match(read('../contextModeMixin.js'), /addEventListener\(MISSION_MAP_SELECT_EVENT[\s\S]*?setPanelCollapsed\('global-context-panel', false, \{ explicit: true \}\)/);
  const panel = read('./rocketLaunchesPanel.js');
  assert.match(panel, /data-mission-nearby-section hidden/);
  assert.match(panel, /renderNearbyMissions\(\);/);
  assert.match(read('./rocketLaunchesOverlay.js'), /ROCKET_MISSION_SELECTED_OVERLAY_SOURCE_ID,\s*spreadMissionCards\(entries\)/);
});
