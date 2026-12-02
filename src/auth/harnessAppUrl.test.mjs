import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyHarnessAppPath, resolveHarnessAppUrl } from './harnessAppUrl.mjs';

test('resolveHarnessAppUrl: an explicit --url wins over the env', () => {
  const env = { BETTER_AUTH_URL: 'http://localhost:3001', PORT: '3001' };
  assert.equal(resolveHarnessAppUrl({ argv: ['--url', 'http://localhost:4391'], env }), 'http://localhost:4391/app');
  assert.equal(resolveHarnessAppUrl({ argv: ['--url', 'http://localhost:4391/app'], env }), 'http://localhost:4391/app');
});

test('resolveHarnessAppUrl: BETTER_AUTH_URL origin + /app, trailing slash and path dropped', () => {
  assert.equal(resolveHarnessAppUrl({ env: { BETTER_AUTH_URL: 'http://localhost:3001' } }), 'http://localhost:3001/app');
  assert.equal(resolveHarnessAppUrl({ env: { BETTER_AUTH_URL: 'http://localhost:3001/', PORT: '9' } }), 'http://localhost:3001/app');
  assert.equal(resolveHarnessAppUrl({ env: { BETTER_AUTH_URL: 'https://gev.example.test/login/' } }), 'https://gev.example.test/app');
});

test('resolveHarnessAppUrl: PORT is used without BETTER_AUTH_URL (invalid URL ignored)', () => {
  assert.equal(resolveHarnessAppUrl({ env: { PORT: '3001' } }), 'http://localhost:3001/app');
  assert.equal(resolveHarnessAppUrl({ env: { PORT: '3001', BETTER_AUTH_URL: 'not a url' } }), 'http://localhost:3001/app');
});

test('resolveHarnessAppUrl: falls back to localhost:4173/app', () => {
  assert.equal(resolveHarnessAppUrl(), 'http://localhost:4173/app');
  assert.equal(resolveHarnessAppUrl({ env: { PORT: 'abc' } }), 'http://localhost:4173/app');
});

test('applyHarnessAppPath: adds or rewrites --url from the resolved URL; an explicit path is kept', () => {
  assert.deepEqual(applyHarnessAppPath(['node', 'track-regression.mjs']), ['node', 'track-regression.mjs', '--url', 'http://localhost:4173/app']);
  assert.deepEqual(applyHarnessAppPath(['node', 't'], { PORT: '3001' }), ['node', 't', '--url', 'http://localhost:3001/app']);
  assert.deepEqual(applyHarnessAppPath(['node', 't', '--url', 'http://localhost:4391/'], { PORT: '3001' }), ['node', 't', '--url', 'http://localhost:4391/app']);
  assert.deepEqual(applyHarnessAppPath(['node', 't', '--url', 'http://localhost:4391/app', '--headful']), ['node', 't', '--url', 'http://localhost:4391/app', '--headful']);
});
