import assert from 'node:assert/strict';
import test from 'node:test';
import {
  MISSION_DIMMED_ALPHA,
  MISSION_MARKER_PIXELS,
  emptyClickClearsSelection,
  escapeClearsSelection,
  missionEntityVisual,
} from './rocketLaunchesDim.js';

test('no selection shows only launch markers at normal size', () => {
  assert.deepEqual(missionEntityVisual('rocket-launch:a', null), {
    role: 'normal', show: true, pixelSize: MISSION_MARKER_PIXELS.normal, alpha: 1,
  });
  assert.equal(missionEntityVisual('rocket-orbit:a', null).show, false);
});

test('selected mission is enlarged and keeps every element', () => {
  for (const id of ['rocket-launch:a', 'rocket-orbit:a', 'rocket-trajectory:a:0', 'rocket-recovery-end:a:1']) {
    const visual = missionEntityVisual(id, 'a');
    assert.equal(visual.role, 'selected', id);
    assert.equal(visual.show, true, id);
  }
  assert.equal(missionEntityVisual('rocket-launch:a', 'a').pixelSize, MISSION_MARKER_PIXELS.selected);
});

test('other missions stay as small translucent markers and lose their paths', () => {
  const dot = missionEntityVisual('rocket-launch:b', 'a');
  assert.equal(dot.role, 'dimmed');
  assert.equal(dot.show, true);
  assert.equal(dot.alpha, MISSION_DIMMED_ALPHA);
  assert.ok(dot.pixelSize < MISSION_MARKER_PIXELS.normal);
  for (const id of ['rocket-orbit:b', 'rocket-trajectory:b:0', 'rocket-satellite:b', 'rocket-transfer:b']) {
    assert.equal(missionEntityVisual(id, 'a').show, false, id);
  }
});

test('an id prefix is not mistaken for the selected mission', () => {
  assert.equal(missionEntityVisual('rocket-launch:ab', 'a').role, 'dimmed');
});

test('a click clears the selection only on empty map', () => {
  const idOf = (entity) => entity.launch || null;
  assert.equal(emptyClickClearsSelection('a', [], idOf), true);
  assert.equal(emptyClickClearsSelection('a', [undefined, {}], idOf), true);
  assert.equal(emptyClickClearsSelection('a', [{ launch: 'b' }], idOf), false);
  assert.equal(emptyClickClearsSelection('a', [{ id: 'flight:1' }], idOf), false);
  assert.equal(emptyClickClearsSelection(null, [], idOf), false);
});

test('Esc clears the selection except in text fields or when handled', () => {
  assert.equal(escapeClearsSelection({ key: 'Escape', target: { tagName: 'DIV' } }, 'a'), true);
  assert.equal(escapeClearsSelection({ key: 'Escape', target: { tagName: 'INPUT' } }, 'a'), false);
  assert.equal(escapeClearsSelection({ key: 'Escape', target: { isContentEditable: true } }, 'a'), false);
  assert.equal(escapeClearsSelection({ key: 'Escape', defaultPrevented: true }, 'a'), false);
  assert.equal(escapeClearsSelection({ key: 'Enter' }, 'a'), false);
  assert.equal(escapeClearsSelection({ key: 'Escape' }, null), false);
});
