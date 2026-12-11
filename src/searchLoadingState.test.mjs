import test from 'node:test';
import assert from 'node:assert/strict';
import { createSearchLoadingState, SEARCH_LOADING_DELAY_MS } from './searchLoadingState.js';

/** Manual clock so tests never wait on real timers. */
function harness() {
  const changes = [];
  let now = 0;
  let nextId = 1;
  const timers = new Map();
  const setTimer = (fn, ms) => { const id = nextId++; timers.set(id, { fn, at: now + ms }); return id; };
  const clearTimer = (id) => { timers.delete(id); };
  const advance = (ms) => {
    now += ms;
    for (const [id, t] of [...timers]) {
      if (t.at <= now) { timers.delete(id); t.fn(); }
    }
  };
  const state = createSearchLoadingState({ onChange: (v) => changes.push(v), setTimer, clearTimer });
  return { state, changes, advance, timers };
}

test('shows nothing when the lookup finishes before the delay', () => {
  const { state, changes, advance, timers } = harness();
  state.begin('a');
  advance(SEARCH_LOADING_DELAY_MS - 1);
  state.end('a');
  advance(SEARCH_LOADING_DELAY_MS * 2);
  assert.deepEqual(changes, []);
  assert.equal(timers.size, 0);
});

test('shows after the delay and clears when the query ends', () => {
  const { state, changes, advance } = harness();
  state.begin('a');
  advance(SEARCH_LOADING_DELAY_MS);
  assert.deepEqual(changes, [true]);
  state.end('a');
  assert.deepEqual(changes, [true, false]);
});

test('a superseded query cannot clear the newer query indicator', () => {
  const { state, changes, advance } = harness();
  state.begin('old');
  advance(SEARCH_LOADING_DELAY_MS);
  state.begin('new');
  state.end('old');
  assert.deepEqual(changes, [true]);
  advance(SEARCH_LOADING_DELAY_MS);
  state.end('new');
  assert.deepEqual(changes, [true, false]);
});

test('end after an error or abort path clears and a repeat end is a no-op', () => {
  const { state, changes, advance } = harness();
  state.begin('a');
  advance(SEARCH_LOADING_DELAY_MS);
  state.end('a');
  state.end('a');
  assert.deepEqual(changes, [true, false]);
});

test('cancel clears a pending or visible indicator for any query', () => {
  const { state, changes, advance } = harness();
  state.begin('a');
  advance(SEARCH_LOADING_DELAY_MS);
  state.cancel();
  assert.deepEqual(changes, [true, false]);
  state.begin('b');
  state.cancel();
  advance(SEARCH_LOADING_DELAY_MS * 2);
  assert.deepEqual(changes, [true, false]);
});
