import { test } from 'node:test';
import assert from 'node:assert/strict';
import { switchGroup } from './navModel.js';
import { areaSwitchFor } from '../../admin/adminNav.js';

const summary = (area, role) => switchGroup({ areaLink: areaSwitchFor(area, role) }).items.map((item) => [item.label, item.href]);

test('the "Switch to" group is titled and always starts with the map link', () => {
  for (const role of ['user', 'admin', 'super_admin']) {
    const group = switchGroup({ areaLink: areaSwitchFor('admin', role) });
    assert.equal(group.title, 'Switch to');
    assert.deepEqual(group.items[0], { id: 'map', label: 'Open map', href: '/app', icon: 'map' }, role);
  }
});

test('a user or admin gets the map link only; no link to an area they cannot use', () => {
  for (const role of ['user', 'admin']) {
    assert.deepEqual(summary('admin', role), [['Open map', '/app']], `${role} on /admin`);
    assert.deepEqual(summary('dev', role), [['Open map', '/app']], `${role} on /dev`);
  }
});

test('a super_admin also gets the other area: Open Admin area from /dev, Open Developer area from /admin', () => {
  assert.deepEqual(summary('dev', 'super_admin'), [['Open map', '/app'], ['Open Admin area', '/admin']]);
  assert.deepEqual(summary('admin', 'super_admin'), [['Open map', '/app'], ['Open Developer area', '/dev']]);
});

test('the map address can be overridden', () => {
  assert.equal(switchGroup({ mapHref: '/app?x=1' }).items[0].href, '/app?x=1');
});
