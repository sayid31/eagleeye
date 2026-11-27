// src/admin/dev/logs/ActionDetailSheet.jsx
/** Full record of one action: facts, args, result, error, cause (a button that filters to the parent) and the camera pose. */
import { ArrowDown, ArrowUp, Filter } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { ACTION_LOG_COPY as T } from '@/copy/en/systemLogs';
import { TONE_CLASSES } from '@/components/app/statusBadgeView.js';
import { cn } from '@/lib/utils';
import { useReturnFocus } from '@/lib/useReturnFocus';
import { ActionOutcomeBadge } from './ActionOutcomeBadge.jsx';
import { actionFacts, outcomeBadge, poseFacts } from './actionLogView.js';

const isEmpty = (value) => !value || Object.keys(value).length === 0;

function JsonSection({ id, title, value }) {
  return (
    <section aria-labelledby={`action-${id}-heading`} className="flex flex-col gap-1.5">
      <h3 id={`action-${id}-heading`} className="text-sm font-medium">{title}</h3>
      {isEmpty(value) ? <p className="text-sm text-muted-foreground">{T.sheet.none}</p>
        : <pre className="max-h-48 overflow-auto rounded-md border bg-muted/50 p-3 font-mono text-xs break-words whitespace-pre-wrap">{JSON.stringify(value, null, 2)}</pre>}
    </section>
  );
}

/** Pose block: six numbers and Upright / Inverted as icon + word. */
export function PoseSection({ pose }) {
  const facts = poseFacts(pose);
  const Icon = facts?.orientation.inverted ? ArrowDown : ArrowUp;
  return (
    <section aria-labelledby="action-pose-heading" className="flex flex-col gap-2">
      <h3 id="action-pose-heading" className="text-sm font-medium">{T.sheet.pose}</h3>
      {facts ? (
        <>
          <p className={cn('inline-flex w-fit items-center gap-1.5 rounded-md px-2 py-1 text-sm font-medium', TONE_CLASSES[facts.orientation.tone])} data-orientation={facts.orientation.inverted ? 'inverted' : 'upright'}>
            <Icon aria-hidden="true" className="size-4" />
            <span className="sr-only">{T.pose.orientation}: </span>{facts.orientation.label}
          </p>
          <dl className="grid gap-1.5 text-sm">
            {facts.rows.map((row) => (
              <div key={row.id} className="flex flex-wrap justify-between gap-x-4">
                <dt className="text-muted-foreground">{row.label}</dt>
                <dd className="font-mono text-xs tabular-nums">{row.value}</dd>
              </div>
            ))}
            <div className="flex flex-wrap justify-between gap-x-4"><dt className="text-muted-foreground">{T.pose.state}</dt><dd className="text-sm">{facts.settled}</dd></div>
          </dl>
        </>
      ) : <p className="text-sm text-muted-foreground">{T.sheet.none}</p>}
    </section>
  );
}

/**
 * @param {{entry: object | null, now: number, onOpenChange: (open: boolean) => void, onFilterId: (id: string) => void}} props
 * The sheet is open while `entry` is set; `onFilterId` filters the list by an action id (the cause).
 */
export function ActionDetailSheet({ entry, now, onOpenChange, onFilterId }) {
  const open = Boolean(entry);
  const returnFocus = useReturnFocus(open);
  const facts = entry ? actionFacts(entry, now) : [];
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="overflow-y-auto sm:max-w-lg" onCloseAutoFocus={returnFocus}>
        <SheetHeader>
          <SheetTitle>{T.sheet.title}</SheetTitle>
          <SheetDescription>{T.sheet.description}</SheetDescription>
        </SheetHeader>
        {entry ? (
          <div className="flex flex-col gap-5 px-4 pb-6">
            <div className="flex flex-wrap items-center gap-2">
              <ActionOutcomeBadge badge={outcomeBadge(entry.outcome)} />
              <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs break-all">{entry.feature}.{entry.action}</code>
            </div>
            <dl className="grid gap-2 text-sm">
              {facts.map((fact) => (
                <div key={fact.id} className="flex flex-wrap justify-between gap-x-4">
                  <dt className="text-muted-foreground">{fact.label}</dt>
                  <dd className={cn('font-medium', fact.id === 'tab' ? 'font-mono text-xs' : 'tabular-nums')}>{fact.value}</dd>
                </div>
              ))}
            </dl>
            <JsonSection id="args" title={T.sheet.args} value={entry.args} />
            <JsonSection id="result" title={T.sheet.result} value={entry.result} />
            {entry.error ? (
              <section aria-labelledby="action-error-heading" className="flex flex-col gap-1.5">
                <h3 id="action-error-heading" className="text-sm font-medium">{T.sheet.error}</h3>
                <p className="font-mono text-xs break-words">{entry.error}</p>
              </section>
            ) : null}
            {entry.cause ? (
              <section aria-labelledby="action-cause-heading" className="flex flex-wrap items-center gap-2">
                <h3 id="action-cause-heading" className="text-sm font-medium">{T.sheet.cause}</h3>
                <code className="font-mono text-xs break-all">{entry.cause}</code>
                <Button variant="outline" size="sm" aria-label={T.sheet.causeFilterFor(entry.cause)} onClick={() => onFilterId(entry.cause)}>
                  <Filter aria-hidden="true" data-icon="inline-start" />
                  {T.sheet.causeFilter}
                </Button>
              </section>
            ) : null}
            <PoseSection pose={entry.pose} />
          </div>
        ) : null}
      </SheetContent>
    </Sheet>
  );
}
