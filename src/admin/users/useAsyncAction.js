/**
 * One API call at a time for a dialog: its busy flag and the English sentence of a failure (never a raw code).
 * `run` resolves to the call's result, or undefined when it failed (the sentence is then in `error`).
 */
import { useCallback, useState } from 'react';
import { errorMessage } from '@/copy/en/errors';
import { clearFieldError } from './usersView.js';

/**
 * @returns {{busy: boolean, error: string, failure: unknown, run: <T>(call: () => Promise<T>) => Promise<T | undefined>, clear: () => void,
 *   clearField: (fields: readonly string[], field: string) => void}}
 */
export function useAsyncAction() {
  const [state, setState] = useState({ busy: false, error: '', failure: null });
  const run = useCallback(async (call) => {
    setState({ busy: true, error: '', failure: null });
    try {
      const result = await call();
      setState({ busy: false, error: '', failure: null });
      return result;
    } catch (failure) {
      setState({ busy: false, error: errorMessage(failure), failure });
      return undefined;
    }
  }, []);
  const clear = useCallback(() => setState((prev) => ({ ...prev, error: '', failure: null })), []);
  /** Clears the failure when it belongs to `field` (called when that field is edited). */
  const clearField = useCallback((fields, field) => setState((prev) => clearFieldError(prev, fields, field)), []);
  return { ...state, run, clear, clearField };
}
