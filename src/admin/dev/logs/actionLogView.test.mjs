import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FEATURES, ORIGINS, OUTCOMES } from '../../../log/actionPolicy.js';
import {
  ALL, EMPTY_FILTER, RANGE_MS, SUMMARY_MAX, actionFacts, actionRow, featureLabel, filterQuery, formatDuration, isFiltered, originLabel, outcomeBadge,
  poseFacts, poseOrientation, summarizeArgs,
} from './actionLogView.js';
import { logQueryString } from './logsApi.js';

const NOW = 1_800_000_000_000;
const entry = {
  id: 'a4', at: NOW - 120_000, actor: 'u-1', role: 'user', tab: 'k3Fz9Q', feature: 'voice', action: 'fly_to_location', origin: 'voice', outcome: 'ok', ms: 2310,
  args: { query: 'Tokyo Tower', viewMode: 'close' }, result: { label: 'Tokyo Tower' }, client: { browser: 'Chrome 141', version: '0.1.1' },
};

test('every feature, outcome and origin of the policy has a label', () => {
  for (const feature of FEATURES) assert.notEqual(featureLabel(feature), feature, feature);
  for (const origin of ORIGINS) assert.notEqual(originLabel(origin), origin, origin);
  for (const outcome of OUTCOMES) assert.ok(outcomeBadge(outcome).label.length > 1, outcome);
});

test('filterQuery: sentinels and blank text drop out; the range becomes a "from" bound; the query string is stable', () => {
  const query = filterQuery({ ...EMPTY_FILTER, feature: 'layer', outcome: 'fail', range: 'hour', actor: ' u-1 ', tab: 'k3Fz9Q', q: ' traffic ' }, { limit: 20, offset: 40 }, NOW);
  assert.deepEqual(query, { feature: 'layer', outcome: 'fail', origin: '', actor: 'u-1', tab: 'k3Fz9Q', q: 'traffic', from: NOW - RANGE_MS.hour, limit: 20, offset: 40 });
  assert.equal(logQueryString(query), `?feature=layer&outcome=fail&actor=u-1&tab=k3Fz9Q&q=traffic&from=${NOW - 3_600_000}&limit=20&offset=40`);
  assert.equal(logQueryString(filterQuery(EMPTY_FILTER, { limit: 20, offset: 0 }, NOW)), '?limit=20');
});

test('isFiltered tells "no match" from "nothing recorded"', () => {
  assert.equal(isFiltered(EMPTY_FILTER), false);
  assert.equal(isFiltered({ ...EMPTY_FILTER, q: '  ' }), false);
  for (const patch of [{ feature: 'nav' }, { outcome: 'ok' }, { origin: 'user' }, { range: 'day' }, { actor: 'u' }, { tab: 'x' }, { q: 'x' }]) {
    assert.equal(isFiltered({ ...EMPTY_FILTER, ...patch }), true, JSON.stringify(patch));
  }
  assert.equal(ALL, EMPTY_FILTER.feature);
});

test('outcomeBadge: icon + word per outcome; unknown reads as failed, never as OK', () => {
  assert.deepEqual(OUTCOMES.map((o) => outcomeBadge(o).label), ['OK', 'Failed', 'Cancelled']);
  assert.deepEqual(OUTCOMES.map((o) => outcomeBadge(o).icon), ['check', 'x', 'ban']);
  assert.equal(outcomeBadge('???').outcome, 'fail');
});

test('formatDuration and summarizeArgs', () => {
  assert.deepEqual([0, 12.4, 999, 2310, undefined, -1].map(formatDuration), ['0 ms', '12 ms', '999 ms', '2.3 s', '—', '—']);
  assert.equal(summarizeArgs({ layerId: 'traffic', enabled: true }), 'layerId=traffic · enabled=true');
  assert.equal(summarizeArgs(undefined), '');
  assert.equal(summarizeArgs({}), '');
  const long = summarizeArgs({ query: 'x'.repeat(200) });
  assert.equal(long.length, SUMMARY_MAX);
  assert.ok(long.endsWith('…'));
});

test('actionRow: code, labels, short tab, duration, summary and times', () => {
  const row = actionRow(entry, NOW);
  assert.equal(row.code, 'voice.fly_to_location');
  assert.equal(row.feature, 'Voice');
  assert.equal(row.badge.label, 'OK');
  assert.equal(row.actor, 'u-1');
  assert.equal(row.tab, 'tab k3Fz9Q');
  assert.equal(row.duration, '2.3 s');
  assert.equal(row.summary, 'query=Tokyo Tower · viewMode=close');
  assert.equal(row.time.relative, '2 min ago');
  assert.equal(row.time.iso, new Date(entry.at).toISOString());
  const system = actionRow({ ...entry, actor: null, tab: null, ms: undefined }, NOW);
  assert.deepEqual([system.actor, system.tab, system.duration], ['System', '', '—']);
});

test('poseOrientation: inverted when upDot < -0.1 or |roll| > 100, with the edges upright', () => {
  assert.equal(poseOrientation({ upDot: 0.97, roll: 0 }).label, 'Upright');
  assert.equal(poseOrientation({ upDot: -0.82, roll: 10 }).label, 'Inverted');
  assert.equal(poseOrientation({ upDot: 0.9, roll: -172 }).label, 'Inverted');
  assert.equal(poseOrientation({ upDot: -0.1, roll: 100 }).inverted, false);
  assert.equal(poseOrientation({ upDot: -0.11 }).inverted, true);
  assert.equal(poseOrientation({ roll: 100.5 }).inverted, true);
  assert.equal(poseOrientation({}).inverted, false);
});

test('poseFacts: six rounded numbers, the orientation and the settled state; none without a pose', () => {
  const facts = poseFacts({ lat: -7.25747, lon: 112.75209, h: 1850.4, heading: 12.34, pitch: -45, roll: 0, upDot: 0.97, settled: false });
  assert.deepEqual(facts.rows.map((r) => r.value), ['-7.25747°', '112.75209°', '1850 m', '12.3°', '-45.0°', '0.0°']);
  assert.equal(facts.orientation.label, 'Upright');
  assert.equal(facts.settled, 'Still moving when recorded');
  assert.equal(poseFacts({ lat: 1 }).rows[2].value, '—');
  assert.equal(poseFacts(undefined), null);
});

test('actionFacts leaves empty fields out', () => {
  assert.deepEqual(actionFacts(entry, NOW).map((f) => f.id), ['outcome', 'origin', 'actor', 'role', 'tab', 'time', 'duration', 'client']);
  assert.deepEqual(actionFacts({ ...entry, role: undefined, tab: null, client: undefined, actor: null }, NOW).map((f) => f.id), ['outcome', 'origin', 'actor', 'time', 'duration']);
});

test('shortenId keeps a short prefix with an ellipsis and leaves short ids alone', async () => {
  const { shortenId } = await import('./actionLogView.js');
  assert.equal(shortenId('0123456789abcdef0123456789abcdef'), '01234567…');
  assert.equal(shortenId('u-1'), 'u-1');
  assert.equal(shortenId(null), '');
});
