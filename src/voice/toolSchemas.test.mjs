// src/voice/toolSchemas.test.mjs
// GEV_TOOL_SCHEMAS is the single source of truth both voice backends'
// wire-format tool lists derive from — a formatter bug here silently
// reshapes every tool call sent to either provider.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GEV_TOOL_SCHEMAS, toOpenAiRealtimeTools } from './toolSchemas.js';

test('GEV_TOOL_SCHEMAS is the authoritative 28-tool inventory, unwrapped', () => {
  assert.equal(GEV_TOOL_SCHEMAS.length, 28);
  const names = GEV_TOOL_SCHEMAS.map((schema) => schema.name);
  assert.equal(new Set(names).size, 28, 'tool names are unique');
  assert.ok(names.includes('fly_to_location'));
  assert.ok(names.includes('control_radio'));
  assert.ok(names.includes('analyst_query'));
  for (const schema of GEV_TOOL_SCHEMAS) {
    assert.ok(!('type' in schema), `${schema.name} must not carry a provider wrapper`);
    assert.ok(schema.description, `${schema.name} has no description`);
    assert.equal(schema.parameters?.type, 'object', `${schema.name} parameters must be an object schema`);
    assert.equal(
      schema.parameters?.additionalProperties,
      false,
      `${schema.name} does not close additionalProperties`,
    );
  }
});

test('toOpenAiRealtimeTools adds the type:function wrapper and nothing else', () => {
  const tools = toOpenAiRealtimeTools(GEV_TOOL_SCHEMAS);
  assert.equal(tools.length, GEV_TOOL_SCHEMAS.length);
  tools.forEach((tool, i) => {
    assert.equal(tool.type, 'function');
    assert.equal(tool.name, GEV_TOOL_SCHEMAS[i].name);
    assert.equal(tool.description, GEV_TOOL_SCHEMAS[i].description);
    assert.deepEqual(tool.parameters, GEV_TOOL_SCHEMAS[i].parameters);
    assert.equal(Object.keys(tool).length, 4, `${tool.name} must be exactly {type, name, description, parameters}`);
  });
});

test('the formatter is pure — it does not mutate the shared schema array', () => {
  const before = JSON.stringify(GEV_TOOL_SCHEMAS);
  toOpenAiRealtimeTools(GEV_TOOL_SCHEMAS);
  assert.equal(JSON.stringify(GEV_TOOL_SCHEMAS), before);
});

/**
 * Strict function-calling rules (OpenAI structured outputs) for one object
 * schema: closed, every property required, and an enum on a nullable type
 * lists null. The Responses backend normalizes a tool sent without `strict`
 * to strict mode when the schema allows it, so a schema that is already
 * strict-valid behaves the same either way.
 */
function strictViolations(parameters) {
  const problems = [];
  const keys = Object.keys(parameters.properties || {});
  if (parameters.additionalProperties !== false) problems.push('additionalProperties must be false');
  const required = new Set(parameters.required || []);
  for (const key of keys) {
    if (!required.has(key)) problems.push(`${key} is not required`);
    const prop = parameters.properties[key];
    const nullable = Array.isArray(prop.type) && prop.type.includes('null');
    if (nullable && Array.isArray(prop.enum) && !prop.enum.includes(null)) problems.push(`${key} enum lacks null`);
  }
  for (const key of required) if (!keys.includes(key)) problems.push(`${key} is required but undeclared`);
  return problems;
}

test('fly_to_location and select_nearest_aircraft are strict-valid and let the model leave the preset empty', () => {
  const byName = new Map(GEV_TOOL_SCHEMAS.map((schema) => [schema.name, schema]));
  for (const name of ['fly_to_location', 'select_nearest_aircraft']) {
    const { parameters } = byName.get(name);
    assert.deepEqual(strictViolations(parameters), [], `${name} must be valid under strict mode`);
    const locationId = parameters.properties.locationId;
    assert.deepEqual(locationId.type, ['string', 'null'], `${name}.locationId must accept null`);
    assert.ok(locationId.enum.includes(null), `${name}.locationId enum must offer null`);
    assert.ok(locationId.enum.includes('denpasar'), `${name}.locationId keeps every preset`);
    assert.doesNotMatch(locationId.description, /matches one of these/, 'no wording that invites the nearest preset');
  }
  const fly = byName.get('fly_to_location').parameters.properties;
  assert.deepEqual(fly.rangeM.type, ['number', 'null']);
  assert.deepEqual(fly.viewMode.type, ['string', 'null']);
  assert.deepEqual(fly.viewMode.enum, ['close', 'overview', null]);
  assert.deepEqual(fly.latitude.type, ['number', 'null']);
  assert.equal(fly.userRequestedRange.type, 'boolean');
  assert.match(fly.rangeM.description, /Ignored unless userRequestedRange is true/);
  // control_radio stays non-strict (see CURRENT-STATE), but its preset can be null too.
  const radioLocation = byName.get('control_radio').parameters.properties.locationId;
  assert.ok(radioLocation.enum.includes(null));
  // The checker itself catches the old, forced shape.
  assert.deepEqual(
    strictViolations({ type: 'object', additionalProperties: false, properties: { a: { type: ['string', 'null'], enum: ['x'] } } }),
    ['a is not required', 'a enum lacks null'],
  );
});
