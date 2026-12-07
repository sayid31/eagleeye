import test from 'node:test';
import assert from 'node:assert/strict';
import { CCTV_PIN_CACHE_MAX, CCTV_PIN_LARGE_MIN_COUNT, CCTV_PIN_MEDIUM_MIN_COUNT, CCTV_PIN_WIDTH_PX } from './cctvPinConstants.js';
import { createLru, formatPinCount, pinCacheKey, pinCacheSize, pinImage, pinMetrics, pinPixelRatio, pinSvg, pinTier } from './cctvPinStyle.js';

test('tier follows the count boundaries; a merged badge is always large', () => {
  assert.equal(pinTier(1), 'small');
  assert.equal(pinTier(CCTV_PIN_MEDIUM_MIN_COUNT - 1), 'small');
  assert.equal(pinTier(CCTV_PIN_MEDIUM_MIN_COUNT), 'medium');
  assert.equal(pinTier(CCTV_PIN_LARGE_MIN_COUNT - 1), 'medium');
  assert.equal(pinTier(CCTV_PIN_LARGE_MIN_COUNT), 'large');
  assert.equal(pinTier(2, 1), 'large');
});

test('count text: plain below 1000, one decimal k above, whole k from 10k', () => {
  assert.equal(formatPinCount(7), '7');
  assert.equal(formatPinCount(999), '999');
  assert.equal(formatPinCount(1000), '1k');
  assert.equal(formatPinCount(1234), '1.2k');
  assert.equal(formatPinCount(1999), '1.9k');
  assert.equal(formatPinCount(9999), '9.9k');
  assert.equal(formatPinCount(12_345), '12k');
  assert.equal(formatPinCount(Number.NaN), '0');
});

test('cache key is the tier, the count text and the pixel ratio', () => {
  assert.equal(pinCacheKey('small', 7, 2), 'small|7|2');
  assert.equal(pinCacheKey('large', 1234, 1), 'large|1.2k|1');
  assert.equal(pinCacheKey('large', 1250, 1), pinCacheKey('large', 1299, 1));
  assert.notEqual(pinCacheKey('small', 7, 1), pinCacheKey('small', 7, 2));
});

test('pixel ratio is a whole number in [1, 3]', () => {
  assert.equal(pinPixelRatio(undefined), 1);
  assert.equal(pinPixelRatio(1.25), 2);
  assert.equal(pinPixelRatio(2), 2);
  assert.equal(pinPixelRatio(5), 3);
});

test('LRU drops the least recently used entry beyond its cap', () => {
  const lru = createLru(2);
  lru.set('a', 1);
  lru.set('b', 2);
  assert.equal(lru.get('a'), 1);
  lru.set('c', 3);
  assert.equal(lru.has('b'), false);
  assert.equal(lru.has('a'), true);
  assert.equal(lru.size, 2);
});

test('rendered pin images are cached and bounded', () => {
  const first = pinImage('medium', 12, 1);
  assert.equal(pinImage('medium', 12, 1), first);
  for (let count = 0; count < CCTV_PIN_CACHE_MAX + 50; count += 1) pinImage('small', count * 1000, 1);
  assert.equal(pinCacheSize(), CCTV_PIN_CACHE_MAX);
});

test('the pin image is an SVG data URI with the pin, the camera glyph and the count', () => {
  const uri = pinImage('large', 1234, 2);
  assert.ok(uri.startsWith('data:image/svg+xml;charset=utf-8,'));
  const svg = decodeURIComponent(uri.slice(uri.indexOf(',') + 1));
  assert.match(svg, />1\.2k<\/text>/);
  assert.match(svg, /M20 10c0 4\.993/);
  assert.match(svg, /M16\.75 12h3\.632/);
  const expectedPx = Math.round(pinMetrics('large').imagePx * 2);
  assert.match(svg, new RegExp(`width="${expectedPx}" height="${expectedPx}"`));
});

test('a longer count widens the chip and keeps it inside the box', () => {
  const widthOf = (text) => Number(/<rect x="[\d.]+" y="2" width="([\d.]+)"/.exec(pinSvg(text, 48))[1]);
  assert.ok(widthOf('1.2k') > widthOf('7'));
  const x = Number(/<rect x="([\d.]+)"/.exec(pinSvg('12k', 48))[1]);
  assert.ok(x >= 0);
});

test('tiers grow in size', () => {
  assert.ok(pinMetrics('small').imagePx < pinMetrics('medium').imagePx);
  assert.ok(pinMetrics('medium').imagePx < pinMetrics('large').imagePx);
  assert.equal(pinMetrics('large').pinWidthPx, CCTV_PIN_WIDTH_PX.large);
});
