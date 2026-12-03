"use client";

import { TriangleAlert } from 'lucide-react';
import { useSession } from 'next-auth/react';
import Link from 'next/link';
import { useMemo } from 'react';
import { useIncidentStore } from '@/store/useIncidentStore';
import { PlotlyChart } from '@/components/incident/PlotlyChart';
import { isMultiApp, MONTH_ORDER, CHART_COLORS, chartBase, incidentMonth } from '@/lib/incidentUtils';
import { detectionMethodLabel } from '@/lib/incidentClassification';
import { formatDurationMs, getTimestampOrderWarnings, summarizeIncidents, type MetricSummary } from '@/lib/incidentMetrics';
import type { Incident } from '@/types/incident';

const c = CHART_COLORS;
const ALERT_SRC_COLORS = [c.g, c.b, c.b2, c.o, c.o2, c.y, c.r, c.p, '#94a3b8', '#64748b', '#94a3b8', '#cbd5e1'];

const CARD_HEAD = 'flex justify-between items-start px-5 pt-[18px] pb-0';
const CARD_BADGE = 'px-[10px] py-[5px] rounded-full text-[10px] font-extrabold uppercase tracking-[0.08em] bg-[rgba(214,106,6,0.10)] dark:bg-[rgba(214,106,6,0.18)] text-[#d66a06] whitespace-nowrap shrink-0';

function buildAlertSourceChart(data: Incident[]) {
  const bySrc: Record<string, number> = {};
  data.forEach((d) => { const m = detectionMethodLabel(d.detectionMethod); bySrc[m] = (bySrc[m] || 0) + 1; });
  const srcs = Object.entries(bySrc).sort((a, b) => b[1] - a[1]);
  return {
    data: [{
      type: 'bar',
      orientation: 'h',
      x: srcs.map((s) => s[1]),
      y: srcs.map((s) => s[0]),
      text: srcs.map((s) => String(s[1])),
      texttemplate: '%{text}',
      textposition: 'outside',
      textfont: { size: 10, color: 'var(--id-text)' },
      cliponaxis: false,
      marker: { color: srcs.map((_, i) => ALERT_SRC_COLORS[i] || '#94a3b8') },
      hovertemplate: '%{y}: %{x}<extra></extra>',
    }],
    layout: { ...chartBase({ l: 170, r: 80, t: 10, b: 40 }) },
  };
}

function buildAlertCoverageChart(data: Incident[], allMonths: string[]) {
  const alertByMonth: Record<string, number> = {};
  allMonths.forEach((m) => {
    const mData = data.filter((d) => incidentMonth(d) === m);
    alertByMonth[m] = mData.length
      ? Math.round((mData.filter((d) => d.alerted).length / mData.length) * 100)
      : 0;
  });
  const alertMonths = Object.keys(alertByMonth).sort((a, b) => MONTH_ORDER.indexOf(a) - MONTH_ORDER.indexOf(b));
  const alertVals = alertMonths.map((m) => alertByMonth[m]);
  return {
    data: [
      {
        type: 'scatter',
        mode: 'lines+markers',
        x: alertMonths,
        y: alertVals,
        line: { color: c.g, width: 3, shape: 'spline' },
        marker: { size: 8, color: c.g },
        fill: 'tozeroy',
        fillcolor: 'rgba(22,163,74,.1)',
        hovertemplate: '%{x}: %{y}%<extra></extra>',
      },
      {
        type: 'scatter',
        mode: 'lines',
        x: alertMonths,
        y: alertMonths.map(() => 70),
        line: { color: c.r, width: 1.5, dash: 'dot' },
        name: '70% target',
        showlegend: true,
        hoverinfo: 'skip',
      },
    ],
    layout: {
      ...chartBase({ l: 50, r: 20, t: 10, b: 40 }),
      yaxis: { gridcolor: 'var(--id-border)', tickfont: { color: 'var(--id-text)' }, zeroline: false, ticksuffix: '%', range: [0, 110] },
      showlegend: true,
      legend: { x: 0.6, y: 1.1, font: { color: 'var(--id-muted)', size: 11 } },
    },
  };
}

function kpis(data: Incident[]) {
  const total = data.length;
  const alertedCount = data.filter((d) => d.alerted).length;
  return {
    total,
    alertedCount,
    alertPct: Math.round((alertedCount / Math.max(total, 1)) * 100),
    dasCausedN: data.filter((d) => d.dasCaused).length,
  };
}

function MultiAppDivider() {
  return (
    <div className="flex items-center gap-4 my-8">
      <div className="flex-1 h-px bg-border" />
      <span className="text-xs font-bold uppercase tracking-widest px-3 py-1 rounded-full text-muted-foreground border border-border">
        Multi-Application Incidents
      </span>
      <div className="flex-1 h-px bg-border" />
    </div>
  );
}

function KpiCard({ accent, children }: { accent: 'accent' | 'blue' | 'green' | 'warn'; children: React.ReactNode }) {
  const bar: Record<string, string> = {
    accent: 'bg-gradient-to-r from-[#d66a06] to-[#f1a24b]',
    blue:   'bg-[#3b82f6]',
    green:  'bg-[#16a34a]',
    warn:   'bg-[#d97706]',
  };
  return (
    <div className="relative overflow-hidden bg-card rounded-2xl border border-border p-5 shadow-xs">
      <div className={`absolute top-0 left-0 right-0 h-0.75 rounded-t-2xl ${bar[accent]}`} />
      {children}
    </div>
  );
}

const MIN_N_FOR_STATS = 3;

function MetricCard({ title, definition, summary }: { title: string; definition: string; summary: MetricSummary }) {
  const enough = summary.n >= MIN_N_FOR_STATS;
  return (
    <KpiCard accent="blue">
      <div className="text-xs font-bold uppercase tracking-wide text-muted-foreground">{title}</div>
      <div className="text-[11px] text-muted-foreground mb-3">{definition}</div>
      {enough ? (
        <>
          <div className="text-xs text-muted-foreground">Median</div>
          <div className="text-3xl font-bold tabular-nums leading-tight text-foreground">{formatDurationMs(summary.median)}</div>
          <div className="mt-2 flex gap-4 text-xs text-muted-foreground tabular-nums">
            <span>p90 <span className="font-semibold text-foreground">{formatDurationMs(summary.p90)}</span></span>
            <span>Mean <span className="font-semibold text-foreground">{formatDurationMs(summary.mean)}</span></span>
          </div>
        </>
      ) : (
        <div className="text-sm font-semibold text-muted-foreground py-3">Insufficient data</div>
      )}
      <div className="mt-2 text-xs text-muted-foreground">n = {summary.n}</div>
      {summary.negativeCount > 0 && (
        <div className="mt-1 text-xs font-semibold text-[#d97706]">
          {summary.negativeCount} with out-of-order timestamps (included; see the list above)
        </div>
      )}
    </KpiCard>
  );
}

// Incident response metrics, computed in code from the lifecycle timestamps.
// Incidents missing a timestamp are left out of that metric (that is what n shows).
function MetricCards({ incidents }: { incidents: Incident[] }) {
  const m = useMemo(() => summarizeIncidents(incidents), [incidents]);
  return (
    <div className="mb-4">
      <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4">
        <MetricCard title="MTTD" definition="Impact start → detected" summary={m.mttd} />
        <MetricCard title="MTTA" definition="Detected → acknowledged" summary={m.mtta} />
        <MetricCard title="Time to Engage" definition="Acknowledged → engaged" summary={m.timeToEngage} />
        <MetricCard title="Time to Mitigate" definition="Impact start → mitigated" summary={m.timeToMitigate} />
        <MetricCard title="Time to Resolve" definition="Impact start → resolved" summary={m.timeToResolve} />
      </div>
      <p className="mt-2 text-xs text-muted-foreground">
        Open incidents and incidents missing a timestamp are excluded from any MTTX metric that needs that timestamp.
        Needs n of {MIN_N_FOR_STATS} or more to show (minimally {MIN_N_FOR_STATS} incidents required to aggregate data).
        p90 uses the nearest-rank method, so when there are fewer than 10 incidents, p90 is simply the longest value.
      </p>
    </div>
  );
}

// Lists incidents whose timestamps are out of order (e.g. resolved before
// mitigated). They stay in the metrics, so this makes them easy to find and fix.
// Admins get a "Fix" link that opens the incident's edit modal.
function TimestampIssues({ incidents, isAdmin }: { incidents: Incident[]; isAdmin: boolean }) {
  const issues = useMemo(
    () => incidents
      .map((inc) => ({ inc, warnings: getTimestampOrderWarnings(inc) }))
      .filter((x) => x.warnings.length > 0),
    [incidents]
  );
  if (issues.length === 0) return null;
  return (
    <div role="status" className="mb-4 flex gap-2 rounded-lg border border-bdr-alert-warning bg-status-warning-bg px-4 py-3 text-sm text-foreground">
      <TriangleAlert size={16} className="text-status-warning shrink-0 mt-0.5" />
      <div className="flex-1">
        <p className="font-semibold">
          {issues.length} {issues.length === 1 ? 'incident has' : 'incidents have'} out-of-order timestamps
        </p>
        <p className="text-xs text-muted-foreground">They are included in the metrics below. Fixing the timestamps corrects the numbers.</p>
        <ul className="mt-2 flex flex-col gap-1">
          {issues.map(({ inc, warnings }) => (
            <li key={inc.id} className="flex flex-wrap items-baseline gap-x-2 text-xs">
              <span className="font-semibold">{inc.title}</span>
              <span className="text-muted-foreground">{warnings.join(' ')}</span>
              {isAdmin && inc.id != null && (
                <Link href={`/admin/incident-management?edit=${inc.id}`} className="font-semibold text-[#d66a06] hover:underline">
                  Fix →
                </Link>
              )}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function KpiSection({ sa }: { sa: ReturnType<typeof kpis> }) {
  return (
    <div className="grid grid-cols-2 gap-4 mb-6">
      <KpiCard accent="green">
        <div className="w-8 h-8 rounded-lg flex items-center justify-center mb-3 bg-[rgba(22,163,74,0.12)] dark:bg-[rgba(22,163,74,0.18)]">
          <svg className="w-4 h-4 text-[#16a34a]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M18 20V10" /><path d="M12 20V4" /><path d="M6 20v-6" />
          </svg>
        </div>
        <div className="text-xs font-bold uppercase tracking-wide mb-1 text-muted-foreground">Alert Coverage</div>
        <div className="text-4xl font-bold tabular-nums leading-none text-foreground">{sa.alertPct}%</div>
        <div className="mt-2 text-xs text-muted-foreground">{sa.alertedCount} of {sa.total} alerted</div>
      </KpiCard>
      <KpiCard accent="accent">
        <div className="w-8 h-8 rounded-lg flex items-center justify-center mb-3 bg-[rgba(214,106,6,0.10)] dark:bg-[rgba(214,106,6,0.18)]">
          <svg className="w-4 h-4 text-[#d66a06]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
          </svg>
        </div>
        <div className="text-xs font-bold uppercase tracking-wide mb-1 text-muted-foreground">DAS Caused</div>
        <div className="text-4xl font-bold tabular-nums leading-none text-foreground">{sa.dasCausedN}</div>
        <div className="mt-2 text-xs text-muted-foreground">{Math.round((sa.dasCausedN / Math.max(sa.total, 1)) * 100)}% of incidents ({sa.dasCausedN} of {sa.total})</div>
      </KpiCard>
    </div>
  );
}

export function ProcessView() {
  const filtered = useIncidentStore((s) => s.filtered);
  const incidents = useIncidentStore((s) => s.incidents);
  const { data: session } = useSession();
  const isAdmin = session?.user?.role === 'Admin';

  const singleApp = useMemo(() => filtered.filter((d) => !isMultiApp(d.product)), [filtered]);
  const multiApp = useMemo(() => filtered.filter((d) => isMultiApp(d.product)), [filtered]);

  const ALL_MONTHS = useMemo(() =>
    [...new Set(incidents.filter((d) => !isMultiApp(d.product)).map((d) => incidentMonth(d)).filter(Boolean))].sort(
      (a, b) => MONTH_ORDER.indexOf(a) - MONTH_ORDER.indexOf(b)
    ), [incidents]);

  const ALL_MONTHS_MA = useMemo(() =>
    [...new Set(incidents.filter((d) => isMultiApp(d.product)).map((d) => incidentMonth(d)).filter(Boolean))].sort(
      (a, b) => MONTH_ORDER.indexOf(a) - MONTH_ORDER.indexOf(b)
    ), [incidents]);

  const sa = kpis(singleApp);
  const ma = kpis(multiApp);

  const alertSourceChart = useMemo(() => buildAlertSourceChart(singleApp), [singleApp]);
  const alertCoverageChart = useMemo(() => buildAlertCoverageChart(singleApp, ALL_MONTHS), [singleApp, ALL_MONTHS]);

  const maAlertSourceChart = useMemo(() => buildAlertSourceChart(multiApp), [multiApp]);
  const maAlertCoverageChart = useMemo(() => buildAlertCoverageChart(multiApp, ALL_MONTHS_MA), [multiApp, ALL_MONTHS_MA]);

  return (
    <div>
      {/* ── Single-Application KPIs ── */}
      <KpiSection sa={sa} />

      <div className="grid grid-cols-2 gap-4 mb-4">
        <div className="border border-border rounded-2xl overflow-hidden bg-card shadow-xs">
          <div className={CARD_HEAD}>
            <div>
              <div className="text-sm font-bold text-foreground">How Was It Detected?</div>
              <div className="text-xs mt-0.5 text-muted-foreground">Detection method breakdown</div>
            </div>
            <span className={CARD_BADGE}>Detection</span>
          </div>
          <PlotlyChart data={alertSourceChart.data} layout={alertSourceChart.layout} className="h-80" />
        </div>
        <div className="border border-border rounded-2xl overflow-hidden bg-card shadow-xs">
          <div className={CARD_HEAD}>
            <div>
              <div className="text-sm font-bold text-foreground">Alert Coverage by Month</div>
              <div className="text-xs mt-0.5 text-muted-foreground">% of incidents with triggered alerts</div>
            </div>
            <span className={CARD_BADGE}>Coverage</span>
          </div>
          <PlotlyChart data={alertCoverageChart.data} layout={alertCoverageChart.layout} className="h-80" />
        </div>
      </div>

      <TimestampIssues incidents={singleApp} isAdmin={isAdmin} />
      <MetricCards incidents={singleApp} />

      {/* ── Multi-Application ── */}
      {multiApp.length > 0 && (
        <>
          <MultiAppDivider />

          <KpiSection sa={ma} />

          <div className="grid grid-cols-2 gap-4 mb-4">
            <div className="border border-border rounded-2xl overflow-hidden bg-card shadow-xs">
              <div className={CARD_HEAD}>
                <div>
                  <div className="text-sm font-bold text-foreground">How Was It Detected?</div>
                  <div className="text-xs mt-0.5 text-muted-foreground">Detection method breakdown</div>
                </div>
                <span className={CARD_BADGE}>Detection</span>
              </div>
              <PlotlyChart data={maAlertSourceChart.data} layout={maAlertSourceChart.layout} className="h-80" />
            </div>
            <div className="border border-border rounded-2xl overflow-hidden bg-card shadow-xs">
              <div className={CARD_HEAD}>
                <div>
                  <div className="text-sm font-bold text-foreground">Alert Coverage by Month</div>
                  <div className="text-xs mt-0.5 text-muted-foreground">% of incidents with triggered alerts</div>
                </div>
                <span className={CARD_BADGE}>Coverage</span>
              </div>
              <PlotlyChart data={maAlertCoverageChart.data} layout={maAlertCoverageChart.layout} className="h-80" />
            </div>
          </div>

          <TimestampIssues incidents={multiApp} isAdmin={isAdmin} />
          <MetricCards incidents={multiApp} />
        </>
      )}
    </div>
  );
}
