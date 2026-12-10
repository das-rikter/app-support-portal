"use client";

// Breakdown table: incidents grouped by one dimension (root-cause category,
// cause, audience, ...), with count and median / p90 time to mitigate and resolve.

import { useMemo, useState } from 'react';
import { useRootCauseCategories } from '@/hooks/useRootCauseCategories';
import { GROUP_DIMENSIONS, MIN_N, groupIncidents, type GroupDimension } from '@/lib/incidentReporting';
import { formatDurationMs, type MetricSummary } from '@/lib/incidentMetrics';
import type { Incident } from '@/types/incident';

const selectClass =
  'border border-border rounded-lg px-2 py-1.5 text-xs cursor-pointer focus:outline-none bg-secondary text-foreground';
const th = 'px-3 py-2 text-[11px] font-bold uppercase tracking-wide text-muted-foreground';

// Median / p90 cells. With fewer than MIN_N incidents behind them the numbers
// are dimmed: they are real values but too few to read as a trend.
function StatCells({ s }: { s: MetricSummary }) {
  const dim = s.n < MIN_N ? 'text-muted-foreground' : 'text-foreground';
  return (
    <>
      <td className={`px-3 py-2 tabular-nums text-right ${dim}`}>{formatDurationMs(s.median)}</td>
      <td className={`px-3 py-2 tabular-nums text-right ${dim}`}>{formatDurationMs(s.p90)}</td>
    </>
  );
}

export function BreakdownTable({ incidents }: { incidents: Incident[] }) {
  const [group, setGroup] = useState<GroupDimension>('rootCauseCategory');
  const { data: categories = [] } = useRootCauseCategories();
  const rows = useMemo(() => groupIncidents(incidents, group, categories), [incidents, group, categories]);

  return (
    <div className="border border-border rounded-2xl overflow-hidden mb-4 bg-card shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 pt-4 pb-3">
        <div>
          <div className="text-sm font-bold text-foreground">Breakdown</div>
          <div className="text-xs mt-0.5 text-muted-foreground">Incident count and time to mitigate / resolve per group</div>
        </div>
        <label className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-muted-foreground">
          Group by
          <select className={selectClass} value={group} onChange={(e) => setGroup(e.target.value as GroupDimension)}>
            {GROUP_DIMENSIONS.map((g) => <option key={g.value} value={g.value}>{g.label}</option>)}
          </select>
        </label>
      </div>
      {rows.length === 0 ? (
        <div className="px-5 pb-5 text-sm text-muted-foreground">No incidents match the current filters.</div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-y border-border">
                <th rowSpan={2} className={`${th} text-left`}>{GROUP_DIMENSIONS.find((g) => g.value === group)?.label}</th>
                <th rowSpan={2} className={`${th} text-right`}>Incidents</th>
                <th colSpan={2} className={`${th} text-center border-l border-border`}>Time to Mitigate</th>
                <th colSpan={2} className={`${th} text-center border-l border-border`}>Time to Resolve</th>
              </tr>
              <tr className="border-b border-border">
                <th className={`${th} text-right border-l border-border`}>Median</th>
                <th className={`${th} text-right`}>p90</th>
                <th className={`${th} text-right border-l border-border`}>Median</th>
                <th className={`${th} text-right`}>p90</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.group} className="border-b border-border last:border-b-0">
                  <td className="px-3 py-2 font-medium text-foreground">{r.group}</td>
                  <td className="px-3 py-2 tabular-nums text-right text-foreground">{r.count}</td>
                  <StatCells s={r.timeToMitigate} />
                  <StatCells s={r.timeToResolve} />
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="px-5 py-3 text-xs text-muted-foreground border-t border-border">
        Grey numbers are based on fewer than {MIN_N} incidents: shown for reference, too few to compare.
        p90 is the time 90% of incidents came in under (nearest-rank method).
      </p>
    </div>
  );
}
