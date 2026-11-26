// src/admin/config/useProviderKeys.js
/**
 * Load/save state of the provider keys: one GET of /api/admin/keys, replaced by the status a save returns. Under Vite a
 * save restarts the dev server (the page reloads itself), so `restarting` stays true afterwards and the buttons stay off;
 * the standalone server replies `restarting: false` (keys live already), so `saveOutcome` is 'applied' and they stay on.
 * Connection-test results are kept per provider for this visit only (the server does not store them); a test started
 * from a table row (`runTest`) and one from the key sheet (`recordTest`) land in the same map.
 */
import { useCallback, useState } from 'react';
import { fetchKeyStatus, testKey } from '../api/adminKeysApi.js';
import { useResource } from '../users/useResource.js';
import { failureMessage } from './failureMessage.js';
import { keySaveOutcome } from './providerKeysView.js';

const load = () => fetchKeyStatus();

/** @returns {{payload: object | null, loading: boolean, error: unknown, reload: () => void, restarting: boolean, saveOutcome: 'restarting' | 'applied' | null, tests: Record<string, {result: string, at: number, message?: string}>, testing: Record<string, boolean>, applySaved: (reply: {status: object, restarting?: boolean}) => void, recordTest: (id: string, outcome: {result?: string, message?: string}) => void, runTest: (id: string) => Promise<void>}} */
export function useProviderKeys() {
  const { data, loading, error, reload } = useResource(load, 'provider-keys');
  const [saved, setSaved] = useState(null);
  const [saveOutcome, setSaveOutcome] = useState(null);
  const [tests, setTests] = useState({});
  const [testing, setTesting] = useState({});
  // Once a restart is under way it stays the outcome: the page is about to reload.
  const applySaved = useCallback((reply) => {
    setSaved(reply.status);
    setSaveOutcome((current) => (current === 'restarting' ? current : keySaveOutcome(reply)));
  }, []);
  const restarting = saveOutcome === 'restarting';
  const recordTest = useCallback((id, outcome) => setTests((current) => ({
    ...current,
    [id]: { result: outcome?.result ?? 'unknown', at: Date.now(), ...(outcome?.message ? { message: outcome.message } : {}) },
  })), []);
  const runTest = useCallback(async (id) => {
    setTesting((current) => ({ ...current, [id]: true }));
    try {
      recordTest(id, await testKey(id));
    } catch (failure) {
      recordTest(id, { result: 'error', message: failureMessage(failure) });
    } finally {
      setTesting((current) => ({ ...current, [id]: false }));
    }
  }, [recordTest]);
  return { payload: saved ?? data, loading, error, reload, restarting, saveOutcome, tests, testing, applySaved, recordTest, runTest };
}
