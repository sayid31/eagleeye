// Extent-based place framing: classification, per-kind floor/cap, no-box defaults, the
// antimeridian / overseas-territory guard, and every investigated place against REAL
// Nominatim jsonv2 responses (src/__fixtures__/nominatimPlaces.json, fetched 2026-12).
//
// Run with: bun run test   (node --test)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  ASSUMED_ASPECT,
  FRAMING_ALTITUDE_FACTOR,
  KIND_TABLE,
  classifyPlace,
  planPlaceFraming,
} from './placeFraming.js';

const PLACES = JSON.parse(fs.readFileSync(new URL('./__fixtures__/nominatimPlaces.json', import.meta.url), 'utf8'));
const KM = 1000;
const plan = (key, options) => planPlaceFraming(PLACES[key], options);

/** test-only: a synthetic hit centred on (0, 0) whose box is `spanDeg` wide and high. */
function syntheticHit(type, addresstype, spanDeg, category = 'place', rank = 20) {
  const half = spanDeg / 2;
  return {
    category, type, addresstype, place_rank: rank, lat: '0', lon: '0',
    boundingbox: [String(-half), String(half), String(-half), String(half)],
  };
}

test('classifyPlace reads category and type before the rank', () => {
  const kinds = Object.fromEntries(Object.entries(PLACES).map(([key, hit]) => [key, classifyPlace(hit)]));
  for (const island of ['sulawesi', 'kalimantan', 'sumatra', 'java', 'bali', 'flores']) {
    assert.equal(kinds[island], 'region', `${island} is an island (rank 17), not a neighbourhood`);
  }
  assert.equal(kinds.javaSea, 'region');
  assert.equal(kinds.asia, 'ocean-continent');
  for (const country of ['newZealand', 'australia', 'japan', 'indonesia', 'norway', 'france', 'unitedStates']) {
    assert.equal(kinds[country], 'country', country);
  }
  for (const state of ['texas', 'aceh', 'sulawesiSelatan', 'sulawesiTengah', 'jawaBarat', 'hawaii']) {
    assert.equal(kinds[state], 'region', state);
  }
  assert.equal(kinds.makassar, 'locality');
  assert.equal(kinds.ubud, 'locality');
  assert.equal(kinds.singaraja, 'locality');
  for (const natural of ['danauToba', 'himalayas', 'mountEverest']) assert.equal(kinds[natural], 'natural', natural);
  assert.equal(kinds.eiffelTower, 'poi');
});

test('classifyPlace falls back to the rank, accepts the v1 `class` spelling, and skips linear features', () => {
  assert.equal(classifyPlace({ place_rank: 0 }), 'ocean-continent');
  assert.equal(classifyPlace({ place_rank: 12 }), 'locality');
  assert.equal(classifyPlace({ place_rank: 19 }), 'district');
  assert.equal(classifyPlace({ place_rank: 30 }), 'poi');
  assert.equal(classifyPlace({}), 'poi');
  assert.equal(classifyPlace({ class: 'natural', type: 'peak', place_rank: 18 }), 'natural');
  assert.equal(classifyPlace({ category: 'place', type: 'suburb', addresstype: 'suburb', place_rank: 19 }), 'district');
  assert.equal(classifyPlace({ category: 'leisure', type: 'park', place_rank: 24 }), 'natural');
  assert.equal(classifyPlace({ category: 'highway', type: 'residential', place_rank: 26 }), null);
  assert.equal(planPlaceFraming({ category: 'highway', type: 'residential', lat: '1', lon: '1' }), null);
});

test('every kind has a floor and a cap that clamp a trusted box', () => {
  // test-only: [type, addresstype, category, kind, span (deg) of a box far below the floor,
  // span of a trusted box whose 1.5 x diagonal is above the cap]
  const cases = [
    ['town', 'town', 'place', 'locality', 0.02, 0.76],
    ['suburb', 'suburb', 'place', 'district', 0.005, 0.07],
    ['lake', 'lake', 'water', 'natural', 0.005, 0.2],
    ['island', 'island', 'place', 'region', 0.3, 17],
    ['administrative', 'country', 'boundary', 'country', 1, 50],
  ];
  for (const [type, addresstype, category, kind, small, large] of cases) {
    const { floorM, capM } = KIND_TABLE[kind];
    const low = planPlaceFraming(syntheticHit(type, addresstype, small, category));
    const high = planPlaceFraming(syntheticHit(type, addresstype, large, category));
    assert.equal(low.kind, kind);
    assert.equal(low.altitudeM, floorM, `${kind} floor`);
    assert.ok(high.altitudeM <= capM && high.altitudeM >= floorM, `${kind} cap`);
    assert.equal(high.altitudeM, capM, `${kind} cap is reached by an oversized box`);
  }
  const poiSmall = planPlaceFraming(syntheticHit('tower', 'man_made', 0.0025, 'man_made', 30)); // ~390 m diagonal
  assert.equal(poiSmall.kind, 'poi');
  assert.ok(Math.abs(poiSmall.altitudeM - FRAMING_ALTITUDE_FACTOR * poiSmall.extentM) <= 1);
  assert.ok(poiSmall.altitudeM >= KIND_TABLE.poi.floorM && poiSmall.altitudeM <= KIND_TABLE.poi.capM);
  const continent = plan('asia');
  assert.ok(continent.altitudeM >= KIND_TABLE['ocean-continent'].floorM);
  assert.ok(continent.altitudeM <= KIND_TABLE['ocean-continent'].capM);
});

test('a trusted box gives 1.5 x its diagonal, centred on the box', () => {
  const p = plan('aceh');
  assert.equal(p.source, 'box');
  assert.ok(Math.abs(p.altitudeM - FRAMING_ALTITUDE_FACTOR * p.extentM) <= 1);
  assert.ok(Math.abs(p.center.lat - 3.8665) < 0.01 && Math.abs(p.center.lng - 96.7314) < 0.01);
});

test('no box, or a point-sized box, uses the per-kind default around the result point', () => {
  for (const [type, addresstype, category, kind] of [
    ['island', 'island', 'place', 'region'],
    ['town', 'town', 'place', 'locality'],
    ['suburb', 'suburb', 'place', 'district'],
    ['peak', 'peak', 'natural', 'natural'],
    ['tower', 'man_made', 'man_made', 'poi'],
    ['administrative', 'country', 'boundary', 'country'],
    ['continent', 'continent', 'place', 'ocean-continent'],
  ]) {
    const hit = { category, type, addresstype, place_rank: kind === 'poi' ? 30 : 20, lat: '10', lon: '20' };
    const none = planPlaceFraming(hit);
    assert.equal(none.kind, kind);
    assert.equal(none.altitudeM, KIND_TABLE[kind].defaultM, `${kind} default`);
    assert.equal(none.source, 'default');
    assert.deepEqual(none.center, { lat: 10, lng: 20 });
    const point = planPlaceFraming({ ...hit, boundingbox: ['9.99995', '10.00005', '19.99995', '20.00005'] });
    assert.equal(point.altitudeM, KIND_TABLE[kind].defaultM, `${kind} point box`);
  }
  assert.equal(plan('mountEverest').source, 'default', 'a peak is a point');
  assert.equal(plan('javaSea').altitudeM, KIND_TABLE.region.defaultM);
  assert.equal(planPlaceFraming({ category: 'place', type: 'town' }), null, 'no box and no point: nothing to frame');
});

test('an antimeridian box is not trusted: New Zealand is not framed from space', () => {
  const nz = plan('newZealand');
  assert.equal(nz.distrust, 'antimeridian');
  assert.equal(nz.source, 'estimate');
  assert.ok(nz.altitudeM <= 7000 * KM, `New Zealand ${nz.altitudeM / KM} km`);
  assert.ok(nz.altitudeM >= KIND_TABLE.country.floorM);
  assert.ok(Math.abs(nz.center.lat - -41.5) < 0.01 && Math.abs(nz.center.lng - 172.83) < 0.01, 'centred on the country, not the box');
});

test('overseas territories do not inflate a country: Norway, France, the United States', () => {
  for (const key of ['norway', 'france', 'unitedStates']) {
    const p = plan(key);
    assert.ok(p.distrust, `${key} box is distrusted`);
    assert.ok(p.altitudeM <= 7000 * KM, `${key} ${p.altitudeM / KM} km`);
    assert.ok(p.altitudeM >= KIND_TABLE.country.floorM, `${key} floor`);
  }
});

test('large countries with an honest box may reach the country cap', () => {
  for (const key of ['canada', 'australia', 'russia']) {
    const p = plan(key);
    assert.ok(p.altitudeM <= KIND_TABLE.country.capM, `${key} cap`);
    assert.ok(p.altitudeM >= 4000 * KM, `${key} ${p.altitudeM / KM} km shows the whole country`);
  }
  assert.equal(plan('canada').altitudeM, KIND_TABLE.country.capM);
  assert.equal(plan('japan').source, 'box');
});

test('the estimate for a small distrusted extent follows the latitude span, not the fallback', () => {
  // test-only: a 1 degree tall country whose box wraps the antimeridian (Fiji-like).
  const hit = {
    category: 'boundary', type: 'administrative', addresstype: 'country', place_rank: 4,
    lat: '-17', lon: '178', boundingbox: ['-18', '-17', '-180', '180'],
  };
  const p = planPlaceFraming(hit);
  const expected = FRAMING_ALTITUDE_FACTOR * 111.32 * 1000 * Math.hypot(1, ASSUMED_ASPECT);
  assert.equal(p.source, 'estimate');
  assert.ok(Math.abs(p.altitudeM - Math.max(KIND_TABLE.country.floorM, expected)) < 2);
});

test('a province is not collapsed by its maritime area, a prefecture with far islands still is', () => {
  for (const key of ['sulawesiSelatan', 'sulawesiTengah', 'jawaBarat', 'aceh']) {
    const p = plan(key);
    assert.equal(p.source, 'box', `${key} keeps its box`);
    assert.ok(p.altitudeM >= 800 * KM, `${key} ${p.altitudeM / KM} km (the old gate gave 78 km)`);
  }
  for (const key of ['hawaii', 'tasmania']) {
    assert.equal(plan(key).distrust, 'off-centre', key);
    assert.equal(plan(key).altitudeM, KIND_TABLE.region.fallbackM, key);
  }
  assert.equal(plan('hawaii', { explicitOverview: true }).source, 'box', 'an explicit overview frames the whole box');
});

test('area kinds look straight down north-up, the others look obliquely and upright', () => {
  for (const [key, kind] of [['asia', 'ocean-continent'], ['indonesia', 'country'], ['sulawesi', 'region'], ['makassar', 'locality']]) {
    const p = plan(key);
    assert.equal(p.kind, kind);
    assert.equal(p.pitchDeg, -90);
    assert.equal(p.headingRad, 0);
    assert.equal(p.rangeM, p.altitudeM, 'straight down: range equals altitude');
  }
  for (const key of ['danauToba', 'mountEverest', 'eiffelTower']) {
    const p = plan(key);
    assert.ok(p.pitchDeg > -90 && p.pitchDeg < 0, `${key} oblique`);
    assert.ok(Math.abs(p.headingRad) <= Math.PI / 2, `${key} readable heading`);
    assert.ok(p.rangeM > p.altitudeM, `${key}: an oblique range is longer than the altitude`);
  }
});

test('every investigated place gets a sensible altitude: never a 250 m close-up for an area', () => {
  for (const [key, hit] of Object.entries(PLACES)) {
    const p = planPlaceFraming(hit);
    const { floorM, capM } = KIND_TABLE[p.kind];
    assert.ok(p.altitudeM >= floorM && p.altitudeM <= capM, `${key} ${p.kind} ${p.altitudeM}`);
    if (p.kind !== 'poi') assert.ok(p.altitudeM >= 3000, `${key} is framed from at least 3 km`);
  }
  for (const key of ['sulawesi', 'kalimantan', 'sumatra', 'java', 'bali', 'flores']) {
    assert.ok(plan(key).altitudeM >= 150 * KM, `${key} island`);
  }
  assert.ok(plan('javaSea').altitudeM >= 150 * KM);
  assert.ok(plan('eiffelTower').altitudeM <= 1000, 'a landmark stays a close view');
});
