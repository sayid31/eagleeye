import test from 'node:test';
import assert from 'node:assert/strict';
import { sanitizeAction, newTabId, maskDigits, sanitizePose, FEATURES, OUTCOMES, ORIGINS, ACTION_TABLE, FORBIDDEN_KEY } from './actionPolicy.js';
import { GEV_TOOL_SCHEMAS } from '../voice/toolSchemas.js';

const ev = (over) => ({ feature: 'layer', action: 'on', outcome: 'ok', ...over });

test('cctv.group_focus keeps level and count and drops other args', () => {
  const entry = sanitizeAction({ feature: 'cctv', action: 'group_focus', outcome: 'ok', args: { level: 'merged', count: 59, url: 'https://x.example.test' } });
  assert.deepEqual(entry.args, { level: 'merged', count: 59 });
  assert.equal(sanitizeAction({ feature: 'cctv', action: 'group_focus', outcome: 'ok', args: { level: 'planet' } }).args.level, undefined);
});

test('constants cover the design', () => {
  assert.equal(FEATURES.length, 15);
  assert.deepEqual([...OUTCOMES], ['ok', 'fail', 'cancelled']);
  assert.equal(ORIGINS.length, 8);
});

test('allowlisted keys pass and others are dropped', () => {
  const out = sanitizeAction(ev({ args: { layerId: 'flights', extra: 'x', coords: 1 }, result: { reason: 'user', junk: 1 }, ms: 12.4 }));
  assert.deepEqual(out.args, { layerId: 'flights' });
  assert.deepEqual(out.result, { reason: 'user' });
  assert.equal(out.ms, 12);
  assert.equal(out.action, 'on');
  assert.equal(sanitizeAction(ev({ action: 'layer.on' })).action, 'on');
});

test('enum, bool and num types are enforced', () => {
  const out = sanitizeAction({ feature: 'voice', action: 'move_camera', outcome: 'ok', args: { motion: 'orbit', direction: 'sideways', speed: 'fast' } });
  assert.deepEqual(out.args, { motion: 'orbit', speed: 'fast' });
  const nums = sanitizeAction({ feature: 'voice', action: 'fly_to_location', outcome: 'ok', args: { latitude: NaN, longitude: Infinity, rangeM: 5, waitForArrival: 'yes' } });
  assert.deepEqual(nums.args, { rangeM: 5 });
});

test('unknown action keeps empty args and result', () => {
  const out = sanitizeAction(ev({ action: 'mystery', args: { a: 1 }, result: { b: 2 } }));
  assert.deepEqual(out.args, {});
  assert.deepEqual(out.result, {});
});

test('invalid feature, outcome or action name gives null', () => {
  assert.equal(sanitizeAction(ev({ feature: 'nope' })), null);
  assert.equal(sanitizeAction(ev({ outcome: 'maybe' })), null);
  assert.equal(sanitizeAction(ev({ action: 'Bad Name!' })), null);
  assert.equal(sanitizeAction(null), null);
});

test('digit masking', () => {
  assert.equal(maskDigits('Jl. Pemuda 31'), 'Jl. Pemuda 31');
  assert.equal(maskDigits('61234'), '#');
  assert.equal(maskDigits('Jl. Pemuda 31 Surabaya 60271'), 'Jl. Pemuda 31 Surabaya #');
  const out = sanitizeAction({ feature: 'nav', action: 'search', outcome: 'ok', args: { query: 'Jl. Pemuda 31, 60271' } });
  assert.equal(out.args.query, 'Jl. Pemuda 31, #');
});

test('emails and key-like strings are redacted inside a query', () => {
  const out = sanitizeAction({ feature: 'nav', action: 'search', outcome: 'ok', args: { query: 'a@b.com sk-abcdefgh12345 Bearer abc.def' } });
  assert.ok(!out.args.query.includes('@'));
  assert.ok(!out.args.query.includes('sk-abcdefgh'));
  assert.ok(!out.args.query.includes('abc.def'));
  assert.match(out.args.query, /\[email\]/);
});

test('strings are capped', () => {
  const q = sanitizeAction({ feature: 'nav', action: 'search', outcome: 'ok', args: { query: 'ab '.repeat(100) } });
  assert.ok(q.args.query.length <= 80);
  const id = sanitizeAction(ev({ args: { layerId: 'x'.repeat(100) } }));
  assert.ok(id.args.layerId.length <= 40);
});

test('forbidden keys are dropped even if a table lists them', () => {
  const entry = ACTION_TABLE['ui.globe_reset'];
  const saved = { args: entry.args, result: entry.result };
  entry.args = { enabled: { t: 'bool' }, email: { t: 'text' }, sessionId: { t: 'id' }, prompt: { t: 'text' }, title: { t: 'text' }, label: { t: 'text' } };
  entry.result = { label: { t: 'text' }, token: { t: 'id' } };
  try {
    const out = sanitizeAction({ feature: 'ui', action: 'globe_reset', outcome: 'ok', args: { enabled: true, email: 'a@b.c', sessionId: 's', prompt: 'p', title: 't', label: 'l' }, result: { label: 'l', token: 't' } });
    assert.deepEqual(out.args, { enabled: true });
    assert.deepEqual(out.result, {});
  } finally {
    Object.assign(entry, saved);
  }
  assert.ok(FORBIDDEN_KEY.test('userEmail') && FORBIDDEN_KEY.test('transcript') && FORBIDDEN_KEY.test('question'));
});

test('forbidden-key rule applies to every table entry', () => {
  for (const [code, spec] of Object.entries(ACTION_TABLE)) {
    for (const key of Object.keys(spec.args)) assert.ok(!FORBIDDEN_KEY.test(key), `${code} arg ${key}`);
    for (const key of Object.keys(spec.result)) {
      if (key === 'label') assert.ok(code.startsWith('nav.') || code.startsWith('voice.'), `${code} label`);
      else assert.ok(!FORBIDDEN_KEY.test(key), `${code} result ${key}`);
    }
  }
});

test('result label is allowed only for nav and voice location results', () => {
  const nav = sanitizeAction({ feature: 'nav', action: 'search', outcome: 'ok', result: { label: 'Surabaya, East Java' } });
  assert.equal(nav.result.label, 'Surabaya, East Java');
  const voice = sanitizeAction({ feature: 'voice', action: 'fly_to_location', outcome: 'ok', result: { label: 'Bandung' } });
  assert.equal(voice.result.label, 'Bandung');
  const other = sanitizeAction({ feature: 'voice', action: 'set_hud', outcome: 'ok', result: { label: 'secret place' } });
  assert.deepEqual(other.result, {});
  const args = sanitizeAction({ feature: 'nav', action: 'search', outcome: 'ok', args: { label: 'x', query: 'ok' } });
  assert.deepEqual(args.args, { query: 'ok' });
});

test('destination source is kept as an enum and free text is dropped', () => {
  const voice = sanitizeAction({
    feature: 'voice', action: 'fly_to_location', outcome: 'ok',
    result: {
      label: 'Singaraja', resolvedBy: 'geocode', resolveReason: 'coordinates-confirmed-by-geocode',
      placesName: 'Toko Singaraja', latitude: -8.11, resolvedFrom: 'free text',
    },
  });
  assert.deepEqual(voice.result, { label: 'Singaraja', resolvedBy: 'geocode', resolveReason: 'coordinates-confirmed-by-geocode' });
  const fallback = sanitizeAction({ feature: 'voice', action: 'fly_to_location', outcome: 'ok', result: { resolvedBy: 'coordinates', resolveReason: 'geocode-disagreed' } });
  assert.deepEqual(fallback.result, { resolvedBy: 'coordinates', resolveReason: 'geocode-disagreed' });
  const junk = sanitizeAction({ feature: 'voice', action: 'fly_to_location', outcome: 'ok', result: { resolvedBy: 'Toko Singaraja', resolveReason: 'because I said so' } });
  assert.deepEqual(junk.result, {});

  const search = sanitizeAction({
    feature: 'nav', action: 'search', outcome: 'ok',
    result: { label: 'Texas State Capitol', resolvedBy: 'places-recovery', resolveReason: 'places-recovery-accepted', lat: 30.27 },
  });
  assert.deepEqual(search.result, { label: 'Texas State Capitol', resolvedBy: 'places-recovery', resolveReason: 'places-recovery-accepted' });
  for (const reason of ['places-recovery-rejected-name', 'places-recovery-rejected-type']) {
    const kept = sanitizeAction({ feature: 'nav', action: 'search', outcome: 'ok', result: { resolvedBy: 'geocode', resolveReason: reason } });
    assert.equal(kept.result.resolveReason, reason);
  }
  const navCoords = sanitizeAction({ feature: 'nav', action: 'search', outcome: 'ok', result: { resolvedBy: 'coordinates' } });
  assert.deepEqual(navCoords.result, {}, 'the search box never resolves by coordinates');
});

test('a failed search is logged with the geocode-upstream-error reason, for the search box and for voice', () => {
  const failed = sanitizeAction({
    feature: 'nav', action: 'search', outcome: 'fail',
    result: { resolvedBy: 'geocode', resolveReason: 'geocode-upstream-error' },
  });
  assert.deepEqual(failed.result, { resolvedBy: 'geocode', resolveReason: 'geocode-upstream-error' });
  const voice = sanitizeAction({
    feature: 'voice', action: 'fly_to_location', outcome: 'fail',
    result: { resolvedBy: 'geocode', resolveReason: 'geocode-upstream-error' },
  });
  assert.equal(voice.result.resolveReason, 'geocode-upstream-error');
});

test('a flight centred on a capital is logged with the fixed centred-on-capital reason, never a city name', () => {
  for (const [feature, action] of [['nav', 'search'], ['voice', 'fly_to_location']]) {
    const kept = sanitizeAction({
      feature, action, outcome: 'ok',
      result: { label: 'Jawa Timur', resolvedBy: 'geocode', resolveReason: 'centred-on-capital', city: 'Surabaya' },
    });
    assert.equal(kept.result.resolveReason, 'centred-on-capital');
    assert.equal(kept.result.city, undefined);
  }
});

test('pose validation drops non-finite numbers', () => {
  const out = sanitizeAction(ev({ feature: 'camera', action: 'inverted', outcome: 'fail', pose: { lat: -7.25, lon: 112.75, h: NaN, heading: 10, pitch: Infinity, roll: 170, upDot: -0.9, settled: true, extra: 1 } }));
  assert.deepEqual(out.pose, { lat: -7.25, lon: 112.75, heading: 10, roll: 170, upDot: -0.9, settled: true });
  assert.equal(sanitizePose({ lat: NaN }), undefined);
  assert.equal(sanitizeAction(ev({ pose: 'x' })).pose, undefined);
});

test('error, cause, id, tab and origin are cleaned', () => {
  const out = sanitizeAction(ev({ error: 'failed for a@b.com code 123456', cause: 'c1', id: 'i1', tab: 'aB3dE9', origin: 'bogus', ageMs: 5 }));
  assert.equal(out.error, 'failed for [email] code #');
  assert.equal(out.origin, 'system');
  assert.equal(out.tab, 'aB3dE9');
  assert.equal(out.cause, 'c1');
  assert.equal(sanitizeAction(ev({ tab: 'bad tab!' })).tab, undefined);
  assert.equal(sanitizeAction(ev({ origin: 'voice' })).origin, 'voice');
});

test('every voice tool has a policy entry', () => {
  assert.ok(GEV_TOOL_SCHEMAS.length >= 28);
  for (const tool of GEV_TOOL_SCHEMAS) {
    const entry = ACTION_TABLE[`voice.${tool.name}`];
    assert.ok(entry, `voice.${tool.name} missing from actionPolicyTable.js`);
    const props = Object.keys(tool.parameters?.properties ?? {});
    for (const key of Object.keys(entry.args)) assert.ok(props.includes(key), `voice.${tool.name} lists unknown arg ${key}`);
  }
});

test('newTabId is 6 base62 characters and varies', () => {
  const ids = new Set();
  for (let i = 0; i < 50; i += 1) {
    const id = newTabId();
    assert.match(id, /^[0-9A-Za-z]{6}$/);
    ids.add(id);
  }
  assert.ok(ids.size > 40);
});
