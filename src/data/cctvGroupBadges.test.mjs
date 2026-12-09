import test from 'node:test';
import assert from 'node:assert/strict';
import { ambientCardsAllowed, badgeCaption, iconCollapsed } from './cctvGroupBadges.js';
import { iconShouldShow } from './cctvPlaneIconOcclusion.js';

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


test('caption is the label and the camera count', () => {
  assert.equal(badgeCaption('Tol Alpha', 12), 'Tol Alpha · 12');
});
