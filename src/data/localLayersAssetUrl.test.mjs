import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const SRC = new URL('..', import.meta.url).pathname;

function sourceFiles(dir) {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) return name === 'local_data' ? [] : sourceFiles(full);
    return /\.(js|jsx)$/.test(name) && !/\.test\./.test(name) ? [full] : [];
  });
}

test('no source module imports a .geojsonl file with ?url', () => {
  const offenders = sourceFiles(SRC).filter((f) => /\.geojsonl\?[^'"]*url/.test(readFileSync(f, 'utf8')));
  assert.deepEqual(offenders, []);
});

test('localLayers.js resolves both geojsonl assets with new URL(import.meta.url)', () => {
  const text = readFileSync(join(SRC, 'data/localLayers.js'), 'utf8');
  for (const name of ['datacenters', 'dams']) {
    assert.match(text, new RegExp(`new URL\\('\\./local_data/${name}/${name}\\.geojsonl', import\\.meta\\.url\\)`));
  }
});
