// src/admin/dev/logs/ActionLogPage.jsx
/**
 * /dev → Server Log → Action Log (super_admin): one record per user or system action, newest first. Filter by feature,
 * outcome, origin, time range, user, tab and text; the detail sheet shows args, result, error, cause and the camera pose
 * (Upright / Inverted). Records are redacted on the server (no email, key, token or spoken text).
 */
import { useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { DataTable } from '@/components/app/DataTable.jsx';
import { EmptyState } from '@/components/app/EmptyState.jsx';
import { PageHeader } from '@/components/app/PageHeader.jsx';
import { ACTION_LOG_COPY as T } from '@/copy/en/systemLogs';
import { useAutoRefresh } from '../lib/useAutoRefresh.js';
import { ActionDetailSheet } from './ActionDetailSheet.jsx';
import { ActionLogToolbar } from './ActionLogToolbar.jsx';
import { actionLogCard, actionLogColumns } from './actionLogColumns.jsx';
import { actionRow, isFiltered } from './actionLogView.js';
import { useActionLog } from './useActionLog.js';

/** Interval of the optional auto-refresh. */
export const ACTION_AUTO_REFRESH_MS = 15_000;

/** Server Log → Action Log page. */
export function ActionLogPage() {
  const log = useActionLog();
  const [autoRefresh, setAutoRefresh] = useState(false);
  const [detail, setDetail] = useState(null);
  useAutoRefresh(() => log.reload({ silent: true }), { enabled: autoRefresh, intervalMs: ACTION_AUTO_REFRESH_MS });

  const now = Date.now();
  const rows = (log.data?.entries ?? []).map((entry) => actionRow(entry, now));
  // The API has no id filter; the free-text search is what matches an id, so the cause button searches for it.
  const filterById = (id) => { log.updateFilter({ q: id }); setDetail(null); };

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={T.title}
        description={T.description}
        actions={(
          <Button variant="outline" size="sm" aria-disabled={log.loading || undefined} onClick={() => { if (!log.loading) void log.reload(); }}>
            <RefreshCw aria-hidden="true" data-icon="inline-start" className={log.loading ? 'animate-spin motion-reduce:animate-none' : undefined} />
            {T.refresh}
          </Button>
        )}
      />
      <DataTable
        caption={T.caption}
        columns={actionLogColumns(setDetail)}
        rows={rows}
        getRowId={(row) => row.id}
        loading={log.loading}
        error={log.error}
        onRetry={log.reload}
        filtered={isFiltered(log.filter)}
        empty={<EmptyState title={T.empty.title} description={T.empty.description} />}
        filteredEmpty={<EmptyState title={T.noMatch.title} description={T.noMatch.description} />}
        toolbar={<ActionLogToolbar filter={log.filter} onChange={log.updateFilter} autoRefresh={autoRefresh} onAutoRefreshChange={setAutoRefresh} />}
        renderCard={(row) => actionLogCard(row, setDetail)}
        pagination={{ total: log.data?.total ?? 0, limit: log.page.limit, offset: log.page.offset, onOffsetChange: log.setOffset, onLimitChange: log.setLimit }}
      />
      <ActionDetailSheet entry={detail} now={now} onOpenChange={(open) => { if (!open) setDetail(null); }} onFilterId={filterById} />
    </div>
  );
}
