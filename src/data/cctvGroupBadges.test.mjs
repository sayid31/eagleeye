import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CCTV_BADGE_ENTER_ALTITUDE_M,
  CCTV_BADGE_EXIT_ALTITUDE_M,
  CCTV_BADGE_MIN_SEPARATION_PX,
  CCTV_GROUP_FLIGHT_MAX_ALTITUDE_M,
  CCTV_GROUP_FLIGHT_MIN_ALTITUDE_M,
} from './cctvConstants.js';
import { ambientCardsAllowed, badgeCaption, groupFlightTarget, iconCollapsed, mergeBadges, nextBadgeMode } from './cctvGroupBadges.js';
import { iconShouldShow } from './cctvPlaneIconOcclusion.js';
import { viewScaleForAltitude } from './detectionPolicy.js';

test('badge altitude equals the detection policy metro boundary', () => {
  assert.equal(viewScaleForAltitude(CCTV_BADGE_ENTER_ALTITUDE_M), 'metro');
  assert.equal(viewScaleForAltitude(CCTV_BADGE_ENTER_ALTITUDE_M - 1), 'city');
});

test('altitude rule: at or below 4500 m individuals, above it badges', () => {
  assert.equal(nextBadgeMode(false, 4500), false);
  assert.equal(nextBadgeMode(false, 4501), true);
  assert.equal(nextBadgeMode(true, 100), false);
  assert.equal(nextBadgeMode(false, 60_000), true);
});

test('hysteresis band keeps the current mode between exit and enter altitude', () => {
  const mid = (CCTV_BADGE_ENTER_ALTITUDE_M + CCTV_BADGE_EXIT_ALTITUDE_M) / 2;
  assert.equal(nextBadgeMode(true, mid), true);
  assert.equal(nextBadgeMode(false, mid), false);
  assert.equal(nextBadgeMode(true, CCTV_BADGE_EXIT_ALTITUDE_M), true);
  assert.equal(nextBadgeMode(true, CCTV_BADGE_EXIT_ALTITUDE_M - 1), false);
  assert.equal(nextBadgeMode(true, Number.NaN), true);
});

test('selected camera is always an individual icon', () => {
  assert.equal(iconCollapsed(true, 'a', ['a']), false);
  assert.equal(iconCollapsed(true, 'b', ['a', null]), true);
  assert.equal(iconCollapsed(false, 'b', []), false);
});

test('ambient cards are hidden in pin mode and return when it is off', () => {
  assert.equal(ambientCardsAllowed(true), false);
  assert.equal(ambientCardsAllowed(false), true);
});

test('a collapsed record is hidden by the shared icon rule', () => {
  assert.equal(iconShouldShow({ groupCollapsed: true }), false);
  assert.equal(iconShouldShow({ groupCollapsed: false, horizonVisible: true }), true);
  assert.equal(iconShouldShow({ horizonVisible: false }), false);
});

const pt = (key, count, x, y) => ({ key, label: key.toUpperCase(), count, x, y });

test('merge: far apart badges stay separate with plain captions', () => {
  const out = mergeBadges([pt('a', 10, 0, 0), pt('b', 5, 500, 0)]);
  assert.deepEqual(out.map((b) => b.caption), [`A ${'·'} 10`, `B ${'·'} 5`]);
  assert.equal(out[0].merged, 0);
});

test('merge: close badges fold into the largest, with totals and a +N label', () => {
  const out = mergeBadges([pt('small', 2, 10, 10), pt('big', 50, 0, 0), pt('mid', 7, 40, 0), pt('far', 3, 900, 900)]);
  assert.equal(out.length, 2);
  assert.equal(out[0].key, 'big');
  assert.equal(out[0].count, 59);
  assert.equal(out[0].merged, 2);
  assert.deepEqual(out[0].memberKeys, ['big', 'mid', 'small']);
  assert.equal(out[0].caption, `BIG +2 more · 59`);
  assert.equal(out[1].caption, badgeCaption('FAR', 3));
});

test('merge: separation threshold is exclusive and greedy by size', () => {
  const sep = CCTV_BADGE_MIN_SEPARATION_PX;
  assert.equal(mergeBadges([pt('a', 5, 0, 0), pt('b', 4, sep, 0)]).length, 2);
  assert.equal(mergeBadges([pt('a', 5, 0, 0), pt('b', 4, sep - 1, 0)]).length, 1);
  // b is near a, c is near b only: greedy compares against kept seeds, so c survives.
  const chain = mergeBadges([pt('a', 9, 0, 0), pt('b', 8, sep - 10, 0), pt('c', 7, 2 * sep - 30, 0)]);
  assert.deepEqual(chain.map((b) => b.key), ['a', 'c']);
  assert.deepEqual(mergeBadges([], sep), []);
});

test('merge: custom separation and tie-break by key are deterministic', () => {
  const out = mergeBadges([pt('b', 3, 0, 0), pt('a', 3, 5, 0)], 10);
  assert.equal(out[0].key, 'a');
  assert.equal(out[0].count, 6);
});

test('flight target: small group fits, ends below the badge exit altitude', () => {
  const target = groupFlightTarget({ south: -6.21, north: -6.19, west: 106.8, span: 0.02 });
  assert.ok(target.altitudeM >= CCTV_GROUP_FLIGHT_MIN_ALTITUDE_M);
  assert.ok(target.altitudeM < CCTV_BADGE_EXIT_ALTITUDE_M);
  assert.ok(Math.abs(target.lat - -6.2) < 1e-9);
  assert.ok(Math.abs(target.lon - 106.81) < 1e-9);
});

test('flight target: a metro-sized group is capped under 4500 m', () => {
  const target = groupFlightTarget({ south: -6.6, north: -5.9, west: 106.4, span: 0.9 });
  assert.equal(target.altitudeM, CCTV_GROUP_FLIGHT_MAX_ALTITUDE_M);
  assert.ok(target.altitudeM < CCTV_BADGE_EXIT_ALTITUDE_M);
  assert.ok(CCTV_GROUP_FLIGHT_MAX_ALTITUDE_M < CCTV_BADGE_ENTER_ALTITUDE_M);
});

test('flight target: a single camera does not dive below the floor; dateline centre wraps', () => {
  assert.equal(groupFlightTarget({ south: 1, north: 1, west: 10, span: 0 }).altitudeM, CCTV_GROUP_FLIGHT_MIN_ALTITUDE_M);
  const wrapped = groupFlightTarget({ south: 0, north: 0.1, west: 179.9, span: 0.2 });
  assert.ok(Math.abs(Math.abs(wrapped.lon) - 180) < 1e-9 || Math.abs(wrapped.lon) > 179.99);
});
