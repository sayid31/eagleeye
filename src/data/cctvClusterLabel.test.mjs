import test from 'node:test';
import assert from 'node:assert/strict';
import { clusterNameLabel } from './cctvClusterLabel.js';

const cam = (name, city, i = 0) => ({ id: `c${i}`, name, city, lat: -8.6, lon: 115.2, url: `https://cam${i}.example.test/s` });
const many = (city, n, from) => Array.from({ length: n }, (_, i) => cam(`Cam ${city} ${from + i}`, city, from + i));

test('108 cameras led by an ATCS camera are named after the dominant city', () => {
  const leader = cam('ATCS Gunung Agung', 'ATCS Gunung Agung', 0);
  const members = [leader, ...many('Denpasar', 80, 1), ...many('Badung', 27, 100)];
  assert.equal(clusterNameLabel(members, leader), 'Denpasar');
});

test('ties go to the leader group, then alphabetical', () => {
  const a = many('Badung', 3, 0);
  const b = many('Denpasar', 3, 10);
  assert.equal(clusterNameLabel([...a, ...b], b[0]), 'Denpasar');
  assert.equal(clusterNameLabel([...a, ...b], a[0]), 'Badung');
  const c = many('Gianyar', 3, 20);
  assert.equal(clusterNameLabel([...b, ...c], a[0]), 'Denpasar');
});

test('a single camera keeps its own name', () => {
  const only = cam('ATCS Gunung Agung', 'Denpasar');
  assert.equal(clusterNameLabel([only], only), 'ATCS Gunung Agung');
});

test('a label equal to a member camera name is never used for a cluster', () => {
  const members = [cam('ATCS Gunung Agung', 'ATCS Gunung Agung', 0), cam('ATCS Gunung Agung', 'ATCS Gunung Agung', 1), cam('ATCS Sanur', 'ATCS Sanur', 2)];
  assert.equal(clusterNameLabel(members, members[0]), '');
});

test('cameras with no region give no name', () => {
  const members = [cam('A', '', 0), cam('B', '', 1)];
  assert.equal(clusterNameLabel(members, members[0]), '');
});
