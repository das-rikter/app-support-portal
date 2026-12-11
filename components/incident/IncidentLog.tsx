"use client";

// Incident Log table on the Overview. Multi-app incidents are one row with a
// "Multi-app" tag. Its own search, Caused and Alert filters and sort apply on top of
// the page filters. "Most affected" counts the rows currently shown per
// product (a multi-app incident counts toward each product), so filtering to
// e.g. internal + not alerted shows which applications have that problem most.

import { useMemo, useState } from 'react';
import { detectionMethodLabel } from '@/lib/incidentClassification';
import { formatDurationMs, getIncidentDurations, type IncidentDurations } from '@/lib/incidentMetrics';
import { incidentDateLabel, incidentTime, isMultiApp, sumByProduct } from '@/lib/incidentUtils';
import type { Incident } from '@/types/incident';

type SortCol = 'date' | 'product' | 'severity' | 'mitigate';
type Caused = '' | 'internal' | 'external';
type Alert = '' | 'yes' | 'no';

const SEVERITIES = ['P1', 'P2', 'P3', 'P4'];
const MOST_AFFECTED_LIMIT = 5;

const SEV_CLASS: Record<string, string> = {
  P1: 'inline-flex px-[9px] py-[3px] rounded-full text-[11px] font-extrabold tracking-[0.04em] bg-[rgba(220,38,38,0.12)] text-[#dc2626] dark:bg-[rgba(220,38,38,0.18)]',
  P2: 'inline-flex px-[9px] py-[3px] rounded-full text-[11px] font-extrabold tracking-[0.04em] bg-[rgba(217,119,6,0.12)] text-[#d97706] dark:bg-[rgba(217,119,6,0.18)]',
  P3: 'inline-flex px-[9px] py-[3px] rounded-full text-[11px] font-extrabold tracking-[0.04em] bg-[rgba(59,130,246,0.12)] text-[#3b82f6] dark:bg-[rgba(59,130,246,0.18)]',
  P4: 'inline-flex px-[9px] py-[3px] rounded-full text-[11px] font-extrabold tracking-[0.04em] bg-[rgba(22,163,74,0.12)] text-[#16a34a] dark:bg-[rgba(22,163,74,0.18)]',
};

const CHIP: Record<string, string> = {
  internal: 'inline-flex px-[9px] py-[3px] rounded-full text-[11px] font-bold bg-[rgba(214,106,6,0.10)] text-[#d66a06] dark:bg-[rgba(214,106,6,0.18)]',
  external: 'inline-flex px-[9px] py-[3px] rounded-full text-[11px] font-bold bg-[rgba(59,130,246,0.12)] text-[#3b82f6] dark:bg-[rgba(59,130,246,0.18)]',
  yes: 'inline-flex px-[9px] py-[3px] rounded-full text-[11px] font-bold bg-[rgba(22,163,74,0.12)] text-[#16a34a] dark:bg-[rgba(22,163,74,0.18)]',
  no: 'inline-flex px-[9px] py-[3px] rounded-full text-[11px] font-bold bg-[rgba(107,114,128,0.12)] text-muted-foreground',
};

const TH = 'sticky top-0 z-[2] px-[14px] py-[10px] text-[11px] uppercase tracking-[0.08em] text-muted-foreground font-bold text-left border-b border-border whitespace-nowrap select-none bg-secondary';
const TD = 'px-[14px] py-3 border-b border-border text-[13px] align-middle';
const controlCls = 'border border-border rounded-lg px-2 py-1.5 text-xs cursor-pointer focus:outline-none bg-secondary text-foreground';
const labelCls = 'flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-muted-foreground';

// Per-incident durations shown in the log, in lifecycle order. Each cell is
// "—" when either of its timestamps is missing (not reached yet, or never recorded).
const DURATION_COLUMNS: { key: keyof IncidentDurations; label: string; title: string }[] = [
  { key: 'mttd', label: 'MTTD', title: 'Time to detect: detected − impact start' },
  { key: 'mtta', label: 'MTTA', title: 'Time to acknowledge: acknowledged − detected' },
  { key: 'timeToEngage', label: 'To Engage', title: 'Time to engage: engaged − acknowledged' },
  { key: 'timeToMitigate', label: 'To Mitigate', title: 'Time to mitigate: mitigated − impact start' },
  { key: 'timeToResolve', label: 'To Resolve', title: 'Time to resolve: resolved − impact start' },
];

function sortRows(rows: Incident[], col: SortCol, dir: 'asc' | 'desc') {
  const value = (d: Incident): number | string | null =>
    col === 'date' ? incidentTime(d)
    : col === 'product' ? d.product
    : col === 'severity' ? SEVERITIES.indexOf(d.severity)
    : getIncidentDurations(d).timeToMitigate;
  return [...rows].sort((a, b) => {
    const va = value(a);
    const vb = value(b);
    // Incidents with no value (not mitigated yet) always go last, whatever the direction.
    if (va === null || vb === null) return va === vb ? 0 : va === null ? 1 : -1;
    if (va < vb) return dir === 'asc' ? -1 : 1;
    if (va > vb) return dir === 'asc' ? 1 : -1;
    return 0;
  });
}

/** Rows per product, most first (ties alphabetical). Multi-app rows count toward each product. */
function countByProduct(rows: Incident[]): [string, number][] {
  return Object.entries(sumByProduct(rows)).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

export function IncidentLog({ incidents, title, subtitle }: {
  incidents: Incident[];
  title: string;
  subtitle: string;
}) {
  const [search, setSearch] = useState('');
  const [caused, setCaused] = useState<Caused>('');
  const [alert, setAlert] = useState<Alert>('');
  const [sortCol, setSortCol] = useState<SortCol>('date');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  const rows = useMemo(() => {
    const q = search.toLowerCase();
    const matching = incidents.filter((d) => {
      if (caused === 'internal' && !d.dasCaused) return false;
      if (caused === 'external' && d.dasCaused) return false;
      if (alert === 'yes' && !d.alerted) return false;
      if (alert === 'no' && d.alerted) return false;
      return !q || d.title.toLowerCase().includes(q) || d.product.toLowerCase().includes(q) ||
        d.function.toLowerCase().includes(q) || (d.cause || '').toLowerCase().includes(q) ||
        detectionMethodLabel(d.detectionMethod).toLowerCase().includes(q);
    });
    return sortRows(matching, sortCol, sortDir);
  }, [incidents, search, caused, alert, sortCol, sortDir]);

  const mostAffected = useMemo(() => countByProduct(rows), [rows]);
  const filtering = !!(search || caused || alert);

  return (
    <div className="border border-border rounded-2xl overflow-hidden mb-4 bg-card shadow-xs">
      <div className="flex flex-wrap justify-between items-center px-5 pt-4 pb-3 gap-3">
        <div>
          <div className="text-sm font-bold text-foreground">{title}</div>
          <div className="text-xs mt-0.5 text-muted-foreground">{subtitle}</div>
        </div>
        <div className="flex flex-wrap gap-2 items-center">
          <input type="text" placeholder="Search…" value={search} onChange={(e) => setSearch(e.target.value)}
            className="border border-border rounded-lg px-3 py-1.5 text-sm w-48 focus:outline-none focus:border-[#d66a06] bg-secondary text-foreground" />
          <label className={labelCls}>
            Caused
            <select value={caused} onChange={(e) => setCaused(e.target.value as Caused)} className={controlCls}>
              <option value="">All</option>
              <option value="internal">Internal</option>
              <option value="external">External</option>
            </select>
          </label>
          <label className={labelCls}>
            Alert
            <select value={alert} onChange={(e) => setAlert(e.target.value as Alert)} className={controlCls}>
              <option value="">All</option>
              <option value="yes">Alerted</option>
              <option value="no">Not alerted</option>
            </select>
          </label>
          <label className={labelCls}>
            Sort
            <select value={sortCol} onChange={(e) => setSortCol(e.target.value as SortCol)} className={controlCls}>
              <option value="date">Date</option>
              <option value="product">Product</option>
              <option value="severity">Severity</option>
              <option value="mitigate">Time to mitigate</option>
            </select>
          </label>
          <select aria-label="Sort direction" value={sortDir} onChange={(e) => setSortDir(e.target.value as 'asc' | 'desc')} className={controlCls}>
            <option value="desc">Desc</option>
            <option value="asc">Asc</option>
          </select>
        </div>
      </div>

      {/* Which products the rows shown come from. Clicking one searches for it. */}
      {mostAffected.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 px-5 pb-3 text-xs">
          <span className="font-bold uppercase tracking-wide text-muted-foreground">Most affected</span>
          {mostAffected.slice(0, MOST_AFFECTED_LIMIT).map(([product, n]) => (
            <button
              key={product}
              type="button"
              onClick={() => setSearch(product)}
              title={`Show only ${product}`}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border border-border bg-secondary text-foreground hover:border-[#d66a06] hover:text-[#d66a06] transition-colors"
            >
              <span className="font-semibold">{product}</span>
              <span className="tabular-nums text-muted-foreground">{n}</span>
            </button>
          ))}
          {mostAffected.length > MOST_AFFECTED_LIMIT && (
            <span className="text-muted-foreground">+{mostAffected.length - MOST_AFFECTED_LIMIT} more</span>
          )}
        </div>
      )}

      <div className="max-h-120 overflow-auto">
        <table className="w-full border-collapse">
          <thead><tr>
            {['Date', 'Product', 'Function', 'Sev', 'Incident Title'].map((h) => (
              <th key={h} className={TH}>{h}</th>
            ))}
            {DURATION_COLUMNS.map((c) => (
              <th key={c.key} className={TH} title={c.title}>{c.label}</th>
            ))}
            {['Root Cause', 'Ownership', 'Alert', 'Detected Via'].map((h) => (
              <th key={h} className={TH}>{h}</th>
            ))}
          </tr></thead>
          <tbody>
            {rows.map((d, i) => {
              const durations = getIncidentDurations(d);
              return (
              <tr key={d.id ?? i} className="hover:bg-secondary/50">
                <td className={TD + ' tabular-nums text-xs font-medium text-muted-foreground whitespace-nowrap'}>{incidentDateLabel(d)}</td>
                <td className={TD + ' font-bold text-[13px]'}>
                  {d.product}
                  {isMultiApp(d.product) && (
                    <span className="ml-1.5 inline-flex px-[7px] py-[2px] rounded-full text-[10px] font-bold uppercase tracking-wide align-middle bg-secondary text-muted-foreground border border-border whitespace-nowrap">
                      Multi-app
                    </span>
                  )}
                </td>
                <td className={TD + ' text-muted-foreground text-xs'}>{d.function}</td>
                <td className={TD}><span className={SEV_CLASS[d.severity]}>{d.severity}</span></td>
                <td className={TD + ' text-[13px] max-w-55'}>{d.title}</td>
                {DURATION_COLUMNS.map((c) => {
                  const ms = durations[c.key];
                  // Negative = timestamps out of order: shown in amber so it gets fixed.
                  const negative = ms !== null && ms < 0;
                  return (
                    <td key={c.key}
                      className={TD + ' tabular-nums text-xs font-medium whitespace-nowrap' +
                        (negative ? ' text-[#d97706] font-semibold' : ms === null ? ' text-muted-foreground' : '')}
                      title={negative ? 'Timestamps out of order' : undefined}>
                      {formatDurationMs(ms)}
                    </td>
                  );
                })}
                <td className={TD + ' text-muted-foreground text-xs'}>{d.cause || '-'}</td>
                <td className={TD}><span className={d.dasCaused ? CHIP.internal : CHIP.external}>{d.dasCaused ? 'Internal' : 'External'}</span></td>
                <td className={TD}><span className={d.alerted ? CHIP.yes : CHIP.no}>{d.alerted ? 'Yes' : 'No'}</span></td>
                <td className={TD + ' text-muted-foreground text-xs'}>{detectionMethodLabel(d.detectionMethod)}</td>
              </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="flex justify-between items-center px-5 py-2.5 text-xs border-t border-border text-muted-foreground">
        <span>
          {rows.length} incident{rows.length !== 1 ? 's' : ''}
          {filtering && ` of ${incidents.length}`}
        </span>
        {filtering ? (
          <button type="button" className="font-semibold hover:text-[#d66a06]"
            onClick={() => { setSearch(''); setCaused(''); setAlert(''); }}>
            Clear log filters
          </button>
        ) : (
          <span>DAS Incident Log</span>
        )}
      </div>
    </div>
  );
}
