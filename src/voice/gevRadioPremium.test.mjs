import { test } from 'node:test';
import assert from 'node:assert/strict';
import { controlRadio } from './gevActions.js';
import { PREMIUM_SEARCH_REASON } from '../geocodePremium.js';

test('voice Radio: an unlisted place without Premium is refused honestly, with no request and no station change', async () => {
  const hadWindow = Object.hasOwn(globalThis, 'window');
  const priorWindow = globalThis.window;
  const priorFetch = globalThis.fetch;
  globalThis.window = { __PREMIUM_LOCKED__: true };
  let requests = 0;
  globalThis.fetch = async () => { requests += 1; return { ok: true, json: async () => [] }; };
  const selected = [];
  const radio = {
    getUIState: () => ({ stationCount: 2, selected: null, filter: 'all', audioState: 'stopped', volume: 0.8 }),
    selectRequestedStation: (criteria) => { selected.push(criteria); return { id: 'x', name: 'X' }; },
  };
  const dataManager = {
    layers: new Map([['radio', { module: radio }]]),
    getLayerUIState: () => radio.getUIState(),
    callLayerMethod: (layerId, methodName, ...args) => radio[methodName]?.(...args),
    isEnabled: () => true,
  };
  try {
    const result = await controlRadio({}, dataManager, { action: 'select', locationQuery: 'a place not in the curated city list' });
    assert.equal(result.ok, false);
    assert.equal(result.error, PREMIUM_SEARCH_REASON);
    assert.equal(requests, 0);
    assert.deepEqual(selected, []);
  } finally {
    globalThis.fetch = priorFetch;
    if (hadWindow) globalThis.window = priorWindow;
    else delete globalThis.window;
  }
});
