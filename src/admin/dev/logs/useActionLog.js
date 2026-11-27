// src/admin/dev/logs/useActionLog.js
/**
 * State of the Action Log page: filter, server page (limit/offset), the current reply and a silent refresh used by the
 * auto-refresh. Free-text filters (search, user, tab) are debounced; a reply that arrives after a newer request was sent
 * is dropped; changing a filter returns to page 1. The time range counts back from the moment of each request.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { DEFAULT_PAGE_SIZE } from '@/components/app/dataTableView.js';
import { useDebouncedValue } from '../lib/useDebouncedValue.js';
import { fetchActions } from './logsApi.js';
import { EMPTY_FILTER, filterQuery } from './actionLogView.js';

/** Pause after the last keystroke before text filters are sent to the server. */
export const ACTION_SEARCH_DEBOUNCE_MS = 300;

/** @returns {{filter: object, page: {limit: number, offset: number}, data: object | null, error: unknown, loading: boolean,
 *   updateFilter: (patch: object) => void, setOffset: (offset: number) => void, setLimit: (limit: number) => void,
 *   reload: (options?: {silent?: boolean}) => Promise<void>}} */
export function useActionLog() {
  const [filter, setFilter] = useState(EMPTY_FILTER);
  const [page, setPage] = useState({ limit: DEFAULT_PAGE_SIZE, offset: 0 });
  const [state, setState] = useState({ data: null, error: null, loading: true });
  const sent = useDebouncedValue(JSON.stringify([filter.q, filter.actor, filter.tab]), ACTION_SEARCH_DEBOUNCE_MS);
  const latest = useRef(0);
  const { feature, outcome, origin, range } = filter;

  const reload = useCallback(async ({ silent = false } = {}) => {
    latest.current += 1;
    const ticket = latest.current;
    const [q, actor, tab] = JSON.parse(sent);
    const query = filterQuery({ feature, outcome, origin, range, q, actor, tab }, page, Date.now());
    if (!silent) setState((current) => ({ ...current, loading: true }));
    try {
      const data = await fetchActions(query);
      if (ticket === latest.current) setState({ data, error: null, loading: false });
    } catch (failure) {
      if (ticket === latest.current) setState((current) => ({ ...current, error: failure, loading: false }));
    }
  }, [feature, outcome, origin, range, sent, page]);

  useEffect(() => { void reload(); }, [reload]);
  useEffect(() => () => { latest.current = Number.MAX_SAFE_INTEGER; }, []);

  return {
    filter, page, ...state, reload,
    updateFilter: (patch) => { setFilter((current) => ({ ...current, ...patch })); setPage((current) => ({ ...current, offset: 0 })); },
    setOffset: (offset) => setPage((current) => ({ ...current, offset })),
    setLimit: (limit) => setPage({ limit, offset: 0 }),
  };
}
