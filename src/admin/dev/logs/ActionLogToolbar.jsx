// src/admin/dev/logs/ActionLogToolbar.jsx
/** Filters of the Action Log: text search, feature, outcome, origin, time range, user, tab and the auto-refresh switch. */
import { Search } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { ACTION_LOG_COPY as T } from '@/copy/en/systemLogs';
import { FEATURES, ORIGINS, OUTCOMES } from '../../../log/actionPolicy.js';
import { ALL, featureLabel, originLabel, outcomeBadge } from './actionLogView.js';

const RANGES = Object.keys(T.ranges);

function Filter({ label, value, allLabel, options, onChange, className }) {
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger aria-label={label} className={className}><SelectValue /></SelectTrigger>
      <SelectContent>
        {allLabel ? <SelectItem value={ALL}>{allLabel}</SelectItem> : null}
        {options.map(([id, text]) => <SelectItem key={id} value={id}>{text}</SelectItem>)}
      </SelectContent>
    </Select>
  );
}

/** @param {{filter: object, onChange: (patch: object) => void, autoRefresh: boolean, onAutoRefreshChange: (on: boolean) => void}} props */
export function ActionLogToolbar({ filter, onChange, autoRefresh, onAutoRefreshChange }) {
  return (
    <>
      <div className="relative w-full sm:w-64">
        <Search aria-hidden="true" className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input type="search" aria-label={T.search} placeholder={T.searchPlaceholder} value={filter.q} className="pl-8" onChange={(event) => onChange({ q: event.target.value })} />
      </div>
      <Filter label={T.featureLabel} value={filter.feature} allLabel={T.allFeatures} options={FEATURES.map((id) => [id, featureLabel(id)])} onChange={(feature) => onChange({ feature })} className="w-full sm:w-40" />
      <Filter label={T.outcomeLabel} value={filter.outcome} allLabel={T.allOutcomes} options={OUTCOMES.map((id) => [id, outcomeBadge(id).label])} onChange={(outcome) => onChange({ outcome })} className="w-full sm:w-36" />
      <Filter label={T.originLabel} value={filter.origin} allLabel={T.allOrigins} options={ORIGINS.map((id) => [id, originLabel(id)])} onChange={(origin) => onChange({ origin })} className="w-full sm:w-40" />
      <Filter label={T.rangeLabel} value={filter.range} options={RANGES.map((id) => [id, T.ranges[id]])} onChange={(range) => onChange({ range })} className="w-full sm:w-40" />
      <Input aria-label={T.actorLabel} placeholder={T.actorPlaceholder} value={filter.actor} className="w-full sm:w-36" onChange={(event) => onChange({ actor: event.target.value })} />
      <Input aria-label={T.tabLabel} placeholder={T.tabPlaceholder} value={filter.tab} className="w-full font-mono sm:w-28" maxLength={6} onChange={(event) => onChange({ tab: event.target.value })} />
      <label className="flex items-center gap-2 text-sm sm:ml-auto" title={T.autoRefreshHint}>
        <Switch checked={autoRefresh} onCheckedChange={onAutoRefreshChange} />
        {T.autoRefresh}
      </label>
    </>
  );
}
