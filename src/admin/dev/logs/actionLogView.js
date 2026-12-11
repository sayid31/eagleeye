// src/admin/dev/logs/actionLogView.js
/**
 * View-model of the Action Log page: filter → API query, outcome badge, table rows, the argument summary and the
 * detail-sheet facts, including the camera-pose orientation. Pure — no DOM, no network. Records are already redacted
 * server-side; nothing here adds data.
 *
 * @module admin/dev/logs/actionLogView
 */
import { ACTION_FEATURE_COPY, ACTION_LOG_COPY as T, ACTION_ORIGIN_COPY, ACTION_OUTCOME_COPY } from '../../../copy/en/systemLogs.js';
import { formatAbsolute, formatRelative } from '../lib/timeView.js';

/** Select value for "no filter" (a Radix Select item cannot have an empty value). */
export const ALL = 'all';

/** @type {{feature: string, outcome: string, origin: string, range: string, actor: string, tab: string, q: string}} */
export const EMPTY_FILTER = Object.freeze({ feature: ALL, outcome: ALL, origin: ALL, range: ALL, actor: '', tab: '', q: '' });

/** Time-range presets → window length in ms (`all` = no lower bound). */
export const RANGE_MS = Object.freeze({ all: 0, hour: 3_600_000, day: 86_400_000, week: 604_800_000, fortnight: 1_209_600_000 });

/** Longest argument summary shown in a table cell. */
export const SUMMARY_MAX = 80;

const OUTCOME_PRESENTATION = Object.freeze({
  ok: { tone: 'success', icon: 'check' },
  fail: { tone: 'destructive', icon: 'x' },
  cancelled: { tone: 'muted', icon: 'ban' },
});

/** @returns {{outcome: string, tone: string, icon: string, label: string}} Unknown outcomes read as failed (never as success). */
export function outcomeBadge(outcome) {
  const key = Object.hasOwn(OUTCOME_PRESENTATION, outcome) ? outcome : 'fail';
  return { outcome: key, ...OUTCOME_PRESENTATION[key], label: ACTION_OUTCOME_COPY[key] };
}

/** Feature label; unknown features read as their key. */
export const featureLabel = (feature) => ACTION_FEATURE_COPY[feature] ?? feature;
/** Origin label; unknown origins read as their key. */
export const originLabel = (origin) => ACTION_ORIGIN_COPY[origin] ?? origin;

/**
 * Filter + page → the `GET /api/admin/actions` query (sentinels and blank text become '', which logQueryString drops).
 * @param {typeof EMPTY_FILTER} filter
 * @param {{limit: number, offset: number}} page
 * @param {number} now Epoch ms the time range counts back from.
 */
export function filterQuery(filter, { limit, offset }, now) {
  const span = RANGE_MS[filter.range] ?? 0;
  return {
    feature: filter.feature === ALL ? '' : filter.feature,
    outcome: filter.outcome === ALL ? '' : filter.outcome,
    origin: filter.origin === ALL ? '' : filter.origin,
    actor: filter.actor.trim(),
    tab: filter.tab.trim(),
    q: filter.q.trim(),
    from: span ? now - span : '',
    limit,
    offset,
  };
}

/** Whether any filter is active (the empty state then says "no match" instead of "nothing recorded"). */
export const isFiltered = (filter) => Object.entries(EMPTY_FILTER).some(([key, blank]) => String(filter[key] ?? blank).trim() !== blank);

/** "12 ms", "2.3 s" or "—" when the duration is unknown. */
export function formatDuration(ms) {
  if (!Number.isFinite(ms) || ms < 0) return '—';
  return ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(1)} s`;
}

/** Length of the id prefix kept in a table cell; the full id stays in the cell title and the detail sheet. */
export const ID_SHORT_LENGTH = 8;

/** First ID_SHORT_LENGTH characters plus "…" for a longer id; shorter ids are returned unchanged. */
export function shortenId(id) {
  const text = String(id ?? '');
  return text.length > ID_SHORT_LENGTH ? `${text.slice(0, ID_SHORT_LENGTH)}…` : text;
}

/** "layerId=traffic · enabled=true", cut at SUMMARY_MAX characters; '' when there are no arguments. */
export function summarizeArgs(args) {
  const text = Object.entries(args ?? {}).map(([key, value]) => `${key}=${typeof value === 'object' ? JSON.stringify(value) : value}`).join(' · ');
  return text.length > SUMMARY_MAX ? `${text.slice(0, SUMMARY_MAX - 1)}…` : text;
}

/** "Chrome 141 · v0.1.1" or ''. */
export function describeClient(client) {
  return [client?.browser, client?.version ? `v${client.version}` : ''].filter(Boolean).join(' · ');
}

/** Same rule as `isInvertedPose` of the client (src/log/actionCameraPose.js): upside down when `upDot < -0.1` or `|roll| > 100`. */
export function poseOrientation(pose) {
  const inverted = (Number.isFinite(pose?.upDot) && pose.upDot < -0.1) || (Number.isFinite(pose?.roll) && Math.abs(pose.roll) > 100);
  return inverted ? { inverted: true, tone: 'destructive', label: T.pose.inverted } : { inverted: false, tone: 'success', label: T.pose.upright };
}

const num = (value, digits, unit = '') => (Number.isFinite(value) ? `${value.toFixed(digits)}${unit}` : '—');

/** Facts of the camera pose in reading order, plus the orientation badge; `null` when the record has no pose. */
export function poseFacts(pose) {
  if (!pose) return null;
  return {
    orientation: poseOrientation(pose),
    settled: pose.settled === false ? T.pose.notSettled : T.pose.settled,
    rows: [
      { id: 'lat', label: T.pose.lat, value: num(pose.lat, 5, '°') },
      { id: 'lon', label: T.pose.lon, value: num(pose.lon, 5, '°') },
      { id: 'h', label: T.pose.height, value: num(pose.h, 0, ' m') },
      { id: 'heading', label: T.pose.heading, value: num(pose.heading, 1, '°') },
      { id: 'pitch', label: T.pose.pitch, value: num(pose.pitch, 1, '°') },
      { id: 'roll', label: T.pose.roll, value: num(pose.roll, 1, '°') },
    ],
  };
}

const toMs = (at) => (typeof at === 'number' ? at : Date.parse(at));

/** The tab id in its short monospace form (`tab k3Fz9Q`), '' when the record has none. */
const tabText = (tab) => (tab ? `${T.tabPrefix} ${tab}` : '');

/**
 * @param {{id: string, at: number, actor: string | null, tab?: string | null, feature: string, action: string, origin: string,
 *   outcome: string, ms?: number, args?: object}} entry
 * @param {number} now
 */
export function actionRow(entry, now) {
  const at = toMs(entry.at);
  return {
    id: entry.id,
    entry,
    code: `${entry.feature}.${entry.action}`,
    feature: featureLabel(entry.feature),
    badge: outcomeBadge(entry.outcome),
    origin: originLabel(entry.origin),
    actor: entry.actor || T.noActor,
    actorShort: entry.actor ? shortenId(entry.actor) : T.noActor,
    tab: tabText(entry.tab),
    duration: formatDuration(entry.ms),
    summary: summarizeArgs(entry.args),
    time: { iso: new Date(at).toISOString(), relative: formatRelative(at, now), absolute: formatAbsolute(at, { now }) },
  };
}

/** Rows of the detail sheet's fact list, in reading order; empty fields are left out. */
export function actionFacts(entry, now) {
  const at = toMs(entry.at);
  const rows = [
    { id: 'outcome', label: T.sheet.outcome, value: outcomeBadge(entry.outcome).label },
    { id: 'origin', label: T.sheet.origin, value: originLabel(entry.origin) },
    { id: 'actor', label: T.sheet.actor, value: entry.actor || T.noActor },
    { id: 'role', label: T.sheet.role, value: entry.role ?? '' },
    { id: 'tab', label: T.sheet.tab, value: entry.tab ?? '' },
    { id: 'time', label: T.sheet.time, value: formatAbsolute(at, { now }) },
    { id: 'duration', label: T.sheet.duration, value: formatDuration(entry.ms) },
    { id: 'client', label: T.sheet.client, value: describeClient(entry.client) },
  ];
  return rows.filter((row) => row.value);
}
