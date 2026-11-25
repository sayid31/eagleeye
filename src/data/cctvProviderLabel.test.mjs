import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CCTV_MAP_LABEL_MAX, cctvCameraName, cctvMapLabel, cctvProviderDisplay } from './cctvProviderLabel.js';

test('a government-portal provider shows the operator and a translated location note', () => {
  assert.equal(cctvProviderDisplay('UNOFFICIAL — ATCS Kota Malang (Internal Demo Only, APPROX. LOCATION)'), 'ATCS Kota Malang (approximate location)');
  assert.equal(cctvProviderDisplay('UNOFFICIAL — CCTV Kabupaten Nganjuk (Internal Demo Only, SOURCE-PUBLISHED LOCATION)'), 'CCTV Kabupaten Nganjuk (location from the source)');
  assert.equal(cctvProviderDisplay('UNOFFICIAL — Bina Marga CCTV Tol portal / toll operator (Internal Demo Only, APPROXIMATE LOCATION)'),
    'Bina Marga CCTV Tol portal / toll operator (approximate location)');
  assert.equal(cctvProviderDisplay('UNOFFICIAL — Jakarta Smart City (Internal Demo Only)'), 'Jakarta Smart City');
});

test('every other provider string passes through unchanged', () => {
  assert.equal(cctvProviderDisplay('City of Austin, TX'), 'City of Austin, TX');
  assert.equal(cctvProviderDisplay(undefined), '');
  assert.equal(cctvProviderDisplay('  TfL JamCams  '), 'TfL JamCams');
});

test('camera names lose the pack suffix; other names pass through', () => {
  assert.equal(cctvCameraName('Traffic Light Pace - Pace Barat (SOURCE-PUBLISHED LOCATION — Live — Unofficial)'), 'Traffic Light Pace - Pace Barat');
  assert.equal(cctvCameraName('Simpang Lima (Live — Unofficial)'), 'Simpang Lima');
  assert.equal(cctvCameraName('Lamar Blvd (Austin)'), 'Lamar Blvd (Austin)');
  assert.equal(cctvCameraName(undefined), '');
});

test('map label is the plain name, cut to the budget with an ellipsis, falling back to the id', () => {
  assert.equal(cctvMapLabel({ id: 'x', name: 'Simpang Lima (Live — Unofficial)' }), 'Simpang Lima');
  const long = cctvMapLabel({ id: 'x', name: 'Traffic Light Pace - Pace Utara Kabupaten Nganjuk (APPROX. LOCATION — Live — Unofficial)' });
  assert.ok(long.length <= CCTV_MAP_LABEL_MAX, long);
  assert.match(long, /^Traffic Light Pace - Pace Utara…$/);
  assert.equal(cctvMapLabel({ id: 'cam-7', name: '' }), 'cam-7');
});
