// src/admin/dev/logs/actionLogColumns.jsx
/** Table columns and the mobile card of the Action Log. Monospace only where the text is log content. */
import { PanelRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ACTION_LOG_COPY as T } from '@/copy/en/systemLogs';
import { ActionOutcomeBadge } from './ActionOutcomeBadge.jsx';
import { LogTime } from './LogTime.jsx';

function ActionCell({ row }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <code className="font-mono text-xs font-medium break-all">{row.code}</code>
      <span className="text-xs text-muted-foreground">{row.feature}</span>
    </div>
  );
}

function ActorCell({ row }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <span className="truncate text-sm" title={row.actor}>{row.actorShort}</span>
      {row.tab ? <code className="font-mono text-xs text-muted-foreground truncate">{row.tab}</code> : null}
    </div>
  );
}

function DetailButton({ row, onOpen }) {
  return (
    <Button variant="ghost" size="icon-sm" aria-label={T.openDetailFor(row.code)} title={T.openDetail} onClick={() => onOpen(row.entry)}>
      <PanelRight aria-hidden="true" />
    </Button>
  );
}

const Summary = ({ row }) => (row.summary ? <p className="line-clamp-2 font-mono text-xs break-words text-muted-foreground" title={row.summary}>{row.summary}</p> : null);

/** @param {(entry: object) => void} onOpen Opens the detail sheet. */
export function actionLogColumns(onOpen) {
  return [
    { id: 'time', header: T.columns.time, cell: (row) => <LogTime time={row.time} /> },
    { id: 'action', header: T.columns.action, className: 'min-w-48', cell: (row) => <ActionCell row={row} /> },
    { id: 'outcome', header: T.columns.outcome, cell: (row) => <ActionOutcomeBadge badge={row.badge} /> },
    { id: 'origin', header: T.columns.origin, cell: (row) => <span className="text-sm">{row.origin}</span> },
    { id: 'actor', header: T.columns.actor, className: 'w-36 min-w-32 max-w-40', cell: (row) => <ActorCell row={row} /> },
    { id: 'duration', header: T.columns.duration, className: 'w-24 min-w-24 text-right', cell: (row) => <span className="text-sm whitespace-nowrap tabular-nums">{row.duration}</span> },
    { id: 'summary', header: T.columns.summary, className: 'min-w-56 max-w-sm whitespace-normal pl-6', cell: (row) => <Summary row={row} /> },
    { id: 'detail', header: T.columns.detail, srOnlyHeader: true, className: 'w-12', cell: (row) => <DetailButton row={row} onOpen={onOpen} /> },
  ];
}

/** Stacked card of a row below the `md` breakpoint. */
export function actionLogCard(row, onOpen) {
  return (
    <div className="flex items-start justify-between gap-2">
      <div className="flex min-w-0 flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2"><ActionOutcomeBadge badge={row.badge} /><span className="text-sm text-muted-foreground">{row.origin}</span></div>
        <ActionCell row={row} />
        <Summary row={row} />
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1"><ActorCell row={row} /><span className="text-xs text-muted-foreground tabular-nums">{row.duration}</span></div>
        <LogTime time={row.time} />
      </div>
      <DetailButton row={row} onOpen={onOpen} />
    </div>
  );
}
