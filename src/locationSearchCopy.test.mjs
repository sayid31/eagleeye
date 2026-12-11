import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SEARCH_FAILED_TOAST, SEARCH_NOT_FOUND_TOAST } from './locationSearchCopy.js';

const mixin = readFileSync(new URL('./navigationLocationMixin.js', import.meta.url), 'utf8');

test('an unknown place and a failed search read differently', () => {
  assert.equal(SEARCH_NOT_FOUND_TOAST, 'Location not found');
  assert.equal(SEARCH_FAILED_TOAST, 'Search failed. Try again.');
});

test('the search box shows "not found" only for an empty answer and "failed" from its catch', () => {
  const notFoundBranch = mixin.slice(mixin.indexOf("act.fail('not found')"), mixin.indexOf('} catch (err) {', mixin.indexOf("act.fail('not found')")));
  assert.match(notFoundBranch, /_showToast\(SEARCH_NOT_FOUND_TOAST\)/);
  const catchBranch = mixin.slice(mixin.indexOf("console.error('[Search] Geocoding failed:'"));
  assert.match(catchBranch.slice(0, 900), /_showToast\(denied \? PREMIUM_SEARCH_REASON : SEARCH_FAILED_TOAST\)/);
  assert.match(catchBranch.slice(0, 900), /geocode-upstream-error/);
});
