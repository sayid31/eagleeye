import test from 'node:test';
import assert from 'node:assert/strict';
import { createConfirmFlow } from './confirmDialogDom.js';

test('a flow that is never confirmed never runs the action (cancel, Esc and backdrop only close)', () => {
  let calls = 0;
  const flow = createConfirmFlow({ run: () => { calls += 1; } });
  assert.equal(calls, 0);
  assert.equal(flow.pending, false);
});

test('confirm runs the action exactly once and reports success', async () => {
  let calls = 0;
  const flow = createConfirmFlow({ run: async () => { calls += 1; } });
  assert.equal(await flow.confirm(), true);
  assert.equal(calls, 1);
  assert.equal(flow.pending, true, 'stays pending: the page is leaving');
});

test('a double click runs the action once, even while the first run is still in flight', async () => {
  let calls = 0;
  let release;
  const flow = createConfirmFlow({ run: () => new Promise((resolve) => { calls += 1; release = resolve; }) });
  const first = flow.confirm();
  assert.equal(flow.pending, true);
  assert.equal(await flow.confirm(), false);
  release();
  assert.equal(await first, true);
  assert.equal(await flow.confirm(), false);
  assert.equal(calls, 1);
});

test('a failing action is reported and re-arms the flow', async () => {
  const errors = [];
  let calls = 0;
  const flow = createConfirmFlow({
    run: () => { calls += 1; if (calls === 1) throw new Error('boom'); },
    onError: (error) => errors.push(error.message),
  });
  assert.equal(await flow.confirm(), false);
  assert.deepEqual(errors, ['boom']);
  assert.equal(flow.pending, false);
  assert.equal(await flow.confirm(), true);
  assert.equal(calls, 2);
});
