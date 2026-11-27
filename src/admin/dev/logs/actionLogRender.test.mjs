import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createJsxLoader } from '../../../testing/jsxLoader.mjs';
import { EMPTY_FILTER, actionRow, outcomeBadge } from './actionLogView.js';

const loader = await createJsxLoader();
after(() => loader.close());
const load = (name) => loader.load(`src/admin/dev/logs/${name}.jsx`);
const NOW = 1_800_000_000_000;
const base = { id: 'a1', at: NOW - 5_000, actor: 'u-1', tab: 'k3Fz9Q', feature: 'layer', action: 'on', origin: 'user', outcome: 'ok', ms: 40, args: { layerId: 'traffic' } };

test('ActionOutcomeBadge: every outcome is an icon plus a word', async () => {
  const { ActionOutcomeBadge } = await load('ActionOutcomeBadge');
  for (const [outcome, word] of [['ok', 'OK'], ['fail', 'Failed'], ['cancelled', 'Cancelled']]) {
    const html = renderToStaticMarkup(h(ActionOutcomeBadge, { badge: outcomeBadge(outcome) }));
    assert.match(html, /<svg[^>]*aria-hidden="true"/, outcome);
    assert.match(html, new RegExp(`>${word}<`), outcome);
    assert.match(html, new RegExp(`data-outcome="${outcome}"`));
  }
});

test('PoseSection: Upright and Inverted are icon + word with the six numbers; no pose says so', async () => {
  const { PoseSection } = await load('ActionDetailSheet');
  const upright = renderToStaticMarkup(h(PoseSection, { pose: { lat: -7.25747, lon: 112.75209, h: 1850, heading: 12, pitch: -45, roll: 0, upDot: 0.97, settled: true } }));
  assert.match(upright, /data-orientation="upright"[^>]*><svg[^>]*aria-hidden="true"[\s\S]*Upright/);
  assert.match(upright, /-7\.25747°/);
  assert.match(upright, /1850 m/);
  const inverted = renderToStaticMarkup(h(PoseSection, { pose: { lat: 35, lon: 139, h: 900, heading: 181, pitch: 40, roll: 172.4, upDot: -0.82, settled: true } }));
  assert.match(inverted, /data-orientation="inverted"[\s\S]*Inverted/);
  assert.doesNotMatch(inverted, />Upright</);
  assert.match(renderToStaticMarkup(h(PoseSection, { pose: undefined })), /None recorded/);
});

test('actionLogColumns + card: monospace short tab, duration, summary and an accessible detail button', async () => {
  const { actionLogCard, actionLogColumns } = await load('actionLogColumns');
  const row = actionRow(base, NOW);
  const columns = actionLogColumns(() => {});
  assert.deepEqual(columns.map((c) => c.id), ['time', 'action', 'outcome', 'origin', 'actor', 'duration', 'summary', 'detail']);
  const actor = renderToStaticMarkup(columns.find((c) => c.id === 'actor').cell(row));
  assert.match(actor, /u-1/);
  assert.match(actor, /<code class="font-mono[^"]*">tab k3Fz9Q<\/code>/);
  assert.match(renderToStaticMarkup(columns.find((c) => c.id === 'detail').cell(row)), /aria-label="View details for layer\.on"/);
  const card = renderToStaticMarkup(actionLogCard(row, () => {}));
  assert.match(card, /layerId=traffic/);
  assert.match(card, />40 ms</);
});

test('ActionLogToolbar: labelled filters for feature, outcome, origin, range, user and tab', async () => {
  const { ActionLogToolbar } = await load('ActionLogToolbar');
  const html = renderToStaticMarkup(h(ActionLogToolbar, { filter: EMPTY_FILTER, onChange() {}, autoRefresh: false, onAutoRefreshChange() {} }));
  for (const label of ['Search actions', 'Feature', 'Outcome', 'Origin', 'Time range', 'Filter by user ID', 'Filter by tab ID']) {
    assert.match(html, new RegExp(`aria-label="${label}"`), label);
  }
  assert.equal((html.match(/data-slot="select-trigger"/g) ?? []).length, 4, 'four dropdown filters');
});
