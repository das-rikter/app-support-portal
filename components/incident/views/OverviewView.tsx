"use client";

import { BreakdownTable } from '@/components/incident/BreakdownTable';
import { IncidentLog } from '@/components/incident/IncidentLog';
import { PlotlyChart } from '@/components/incident/PlotlyChart';
import { CHART_COLORS, chartBase, isMultiApp, downtimeMinutes } from '@/lib/incidentUtils';
import { lastTwelveMonths } from '@/lib/dateRanges';
import { monthlyBreakdown, type MonthRow } from '@/lib/incidentReporting';
import { rootCauseLabel, type RootCauseCategoryOption } from '@/lib/rootCauseCategories';
import { useRootCauseCategories } from '@/hooks/useRootCauseCategories';
import { useIncidentStore } from '@/store/useIncidentStore';
import type { Incident } from '@/types/incident';
import { useMemo, useState } from 'react';

const c = CHART_COLORS;
const CAUSE_COLORS = [c.o, c.o2, c.o3, c.b, c.b2, c.b3, c.g, c.y, c.r, c.p, '#94a3b8', '#64748b'];

function calcLeftMargin(names: string[]): number {
  if (!names.length) return 50;
  return Math.max(Math.max(...names.map((n) => n.length)) * 8 + 20, 60);
}

// One bar per Phoenix month ("Jan 2026"), empty months included.
function buildMonthlyChart(rows: MonthRow[]) {
  const counts = rows.map((r) => r.count);
  const maxVal = Math.max(...counts, 0);
  return {
    data: [{
      type: 'bar',
      x: rows.map((r) => r.label),
      y: counts,
      text: counts.map(String),
      textposition: 'outside',
      textfont: { size: 12, color: 'var(--id-text)' },
      marker: { color: counts.map((v) => (v === maxVal && maxVal > 0 ? 'var(--id-accent)' : 'var(--id-accent2)')), line: { width: 0 } },
      hovertemplate: '%{x}: %{y} incidents<extra></extra>',
    }],
    layout: { ...chartBase({ l: 40, r: 10, t: 30, b: 40 }) },
  };
}

function buildDowntimeChart(data: Incident[]) {
  const dtByProd: Record<string, number> = {};
  data.forEach((d) => { dtByProd[d.product] = (dtByProd[d.product] || 0) + downtimeMinutes(d) / 60; });
  const entries = Object.entries(dtByProd).sort((a, b) => b[1] - a[1]);
  const autoMargin = calcLeftMargin(entries.map((e) => e[0]));
  return {
    data: [{
      type: 'bar',
      x: entries.map((e) => +e[1].toFixed(1)),
      y: entries.map((e) => e[0]),
      orientation: 'h',
      text: entries.map((e) => `${e[1].toFixed(1)}h`),
      texttemplate: '%{text}',
      textposition: 'outside',
      textfont: { size: 11, color: 'var(--id-text)' },
      cliponaxis: false,
      marker: { color: entries.map((_, i) => (i === 0 ? 'var(--id-blue)' : 'var(--id-blue-soft)')) },
      hovertemplate: '%{y}: %{x}h to mitigate<extra></extra>',
    }],
    layout: {
      ...chartBase({ l: autoMargin, r: 80, t: 10, b: 40 }),
      xaxis: { gridcolor: 'var(--id-border)', tickfont: { color: 'var(--id-text)' }, zeroline: false, ticksuffix: 'h', automargin: true },
      yaxis: { gridcolor: 'var(--id-border)', tickfont: { color: 'var(--id-text)' }, zeroline: false, automargin: true },
    },
  };
}

function buildProductVolChart(data: Incident[]) {
  const byProd: Record<string, number> = {};
  data.forEach((d) => { byProd[d.product] = (byProd[d.product] || 0) + 1; });
  const prods = Object.entries(byProd).sort((a, b) => b[1] - a[1]);
  const autoMargin = calcLeftMargin(prods.map((p) => p[0]));
  return {
    data: [{
      type: 'bar',
      orientation: 'h',
      x: prods.map((p) => p[1]),
      y: prods.map((p) => p[0]),
      text: prods.map((p) => String(p[1])),
      texttemplate: '%{text}',
      textposition: 'outside',
      textfont: { size: 11, color: 'var(--id-text)' },
      cliponaxis: false,
      marker: { color: prods.map((_, i) => (i === 0 ? 'var(--id-accent)' : i === 1 ? 'var(--id-accent2)' : 'var(--id-accent-bg)')) },
      hovertemplate: '%{y}: %{x} incidents<extra></extra>',
    }],
    layout: {
      ...chartBase({ l: autoMargin, r: 80, t: 10, b: 40 }),
      xaxis: { automargin: true },
      yaxis: { automargin: true },
    },
  };
}

// Share of incidents per root-cause category (not the free-text cause).
function buildCausesChart(data: Incident[], categories: RootCauseCategoryOption[]) {
  const byCategory: Record<string, number> = {};
  data.forEach((d) => {
    const label = rootCauseLabel(d.rootCauseCategory, categories);
    byCategory[label] = (byCategory[label] || 0) + 1;
  });
  const causes = Object.entries(byCategory).sort((a, b) => b[1] - a[1]);
  return {
    data: [{
      type: 'pie',
      labels: causes.map((ca) => ca[0]),
      values: causes.map((ca) => ca[1]),
      marker: { colors: causes.map((_, i) => CAUSE_COLORS[i] || '#94a3b8') },
      textinfo: 'label+percent',
      textposition: 'outside',
      automargin: true,
      hovertemplate: '%{label}: %{value}<extra></extra>',
    }],
    layout: {
      ...chartBase({ l: 10, r: 10, t: 10, b: 10 }),
      showlegend: false,
    },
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

const CARD_HEAD = 'flex justify-between items-start px-5 pt-[18px] pb-0';
const CARD_BADGE = 'px-[10px] py-[5px] rounded-full text-[10px] font-extrabold uppercase tracking-[0.08em] bg-[rgba(214,106,6,0.10)] dark:bg-[rgba(214,106,6,0.18)] text-[#d66a06] whitespace-nowrap shrink-0';

function KpiCard({ accent, children }: { accent: 'accent' | 'blue' | 'green' | 'warn'; children: React.ReactNode }) {
  const bar: Record<string, string> = {
    accent: 'bg-gradient-to-r from-[#d66a06] to-[#f1a24b]',
    blue: 'bg-[#3b82f6]',
    green: 'bg-[#16a34a]',
    warn: 'bg-[#d97706]',
  };
  return (
    <div className="relative overflow-hidden bg-card rounded-2xl border border-border p-5 shadow-xs">
      <div className={`absolute top-0 left-0 right-0 h-0.75 rounded-t-2xl ${bar[accent]}`} />
      {children}
    </div>
  );
}

export function OverviewView() {
  const filtered = useIncidentStore((s) => s.filtered);
  const filteredAnyDate = useIncidentStore((s) => s.filteredAnyDate);
  const singleApp = useMemo(() => filtered.filter((d) => !isMultiApp(d.product)), [filtered]);
  const multiApp = useMemo(() => filtered.filter((d) => isMultiApp(d.product)), [filtered]);

  // "Incidents by Month" always shows the last 12 months, whatever range is
  // selected (the other filters still apply).
  const [now] = useState(() => new Date());
  const monthly = useMemo(() => {
    const months = lastTwelveMonths(now);
    return {
      single: monthlyBreakdown(filteredAnyDate.filter((d) => !isMultiApp(d.product)), months),
      multi: monthlyBreakdown(filteredAnyDate.filter((d) => isMultiApp(d.product)), months),
    };
  }, [filteredAnyDate, now]);

  const total = singleApp.length;
  const p1Count = singleApp.filter((d) => d.severity === 'P1').length;
  const totalHrs = singleApp.reduce((s, d) => s + downtimeMinutes(d) / 60, 0);
  const alertPct = Math.round((singleApp.filter((d) => d.alerted).length / Math.max(total, 1)) * 100);
  const dasCausedPct = Math.round((singleApp.filter((d) => d.dasCaused).length / Math.max(total, 1)) * 100);

  const maTotal = multiApp.length;
  const maP1Count = multiApp.filter((d) => d.severity === 'P1').length;
  const maTotalHrs = multiApp.reduce((s, d) => s + downtimeMinutes(d) / 60, 0);
  const maAlertPct = Math.round((multiApp.filter((d) => d.alerted).length / Math.max(maTotal, 1)) * 100);
  const maDasCausedPct = Math.round((multiApp.filter((d) => d.dasCaused).length / Math.max(maTotal, 1)) * 100);

  const { data: categories = [] } = useRootCauseCategories();

  const charts = useMemo(() => ({
    monthly: buildMonthlyChart(monthly.single),
    downtime: buildDowntimeChart(singleApp),
    productVol: buildProductVolChart(singleApp),
    causes: buildCausesChart(singleApp, categories),
  }), [monthly, singleApp, categories]);

  const maCharts = useMemo(() => ({
    monthly: buildMonthlyChart(monthly.multi),
    downtime: buildDowntimeChart(multiApp),
    productVol: buildProductVolChart(multiApp),
    causes: buildCausesChart(multiApp, categories),
  }), [monthly, multiApp, categories]);

  return (
    <div>
      {/* ── Single-Application KPIs ── */}
      <div className="grid grid-cols-4 gap-4 mb-6">
        <KpiCard accent="accent">
          <div className="w-8 h-8 rounded-lg flex items-center justify-center mb-3 bg-[rgba(214,106,6,0.10)] dark:bg-[rgba(214,106,6,0.18)]">
            <svg className="w-4 h-4 text-[#d66a06]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z" />
            </svg>
          </div>
          <div className="text-xs font-bold uppercase tracking-wide mb-1 text-muted-foreground">Total Incidents</div>
          <div className="text-4xl font-bold tabular-nums leading-none text-foreground">{total}</div>
          <div className="flex justify-between mt-2 text-xs text-muted-foreground">
            <span>Selected range</span>
            <span className="font-bold text-[#dc2626]">{p1Count} P1s</span>
          </div>
        </KpiCard>
        <KpiCard accent="blue">
          <div className="w-8 h-8 rounded-lg flex items-center justify-center mb-3 bg-[rgba(59,130,246,0.12)] dark:bg-[rgba(59,130,246,0.18)]">
            <svg className="w-4 h-4 text-[#3b82f6]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <circle cx="12" cy="12" r="10" /><polyline points="12 6 12 12 16 14" />
            </svg>
          </div>
          <div className="text-xs font-bold uppercase tracking-wide mb-1 text-muted-foreground">Total Hours to Mitigate</div>
          <div className="text-4xl font-bold tabular-nums leading-none text-foreground">{totalHrs.toFixed(0)}</div>
          <div className="mt-2 text-xs text-muted-foreground">Cumulative duration</div>
        </KpiCard>
        <KpiCard accent="green">
          <div className="w-8 h-8 rounded-lg flex items-center justify-center mb-3 bg-[rgba(22,163,74,0.12)] dark:bg-[rgba(22,163,74,0.18)]">
            <svg className="w-4 h-4 text-[#16a34a]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" /><polyline points="22 4 12 14.01 9 11.01" />
            </svg>
          </div>
          <div className="text-xs font-bold uppercase tracking-wide mb-1 text-muted-foreground">Alert Coverage</div>
          <div className="text-4xl font-bold tabular-nums leading-none text-foreground">{alertPct}%</div>
          <div className="flex justify-between mt-2 text-xs text-muted-foreground">
            <span>Alerts triggered</span>
            <span className={`font-bold ${alertPct >= 70 ? 'text-[#16a34a]' : 'text-[#d97706]'}`}>
              {alertPct >= 70 ? 'Good' : 'Needs work'}
            </span>
          </div>
        </KpiCard>
        <KpiCard accent="warn">
          <div className="w-8 h-8 rounded-lg flex items-center justify-center mb-3 bg-[rgba(217,119,6,0.12)] dark:bg-[rgba(217,119,6,0.18)]">
            <svg className="w-4 h-4 text-[#d97706]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
            </svg>
          </div>
          <div className="text-xs font-bold uppercase tracking-wide mb-1 text-muted-foreground">Internal (DAS)</div>
          <div className="text-4xl font-bold tabular-nums leading-none text-foreground">{dasCausedPct}%</div>
          <div className="mt-2 text-xs text-muted-foreground">DAS-caused incidents</div>
        </KpiCard>
      </div>

      {/* Chart Row 1 */}
      <div className="grid grid-cols-2 gap-4 mb-4">
        <div className="border border-border rounded-2xl overflow-hidden bg-card shadow-xs">
          <div className={CARD_HEAD}>
            <div>
              <div className="text-sm font-bold text-foreground">Incidents by Month</div>
              <div className="text-xs mt-0.5 text-muted-foreground">Last 12 months, whatever range is selected</div>
            </div>
            <span className={CARD_BADGE}>Last 12 months</span>
          </div>
          <PlotlyChart data={charts.monthly.data} layout={charts.monthly.layout} className="h-70" />
        </div>
        <div className="border border-border rounded-2xl overflow-hidden bg-card shadow-xs">
          <div className={CARD_HEAD}>
            <div>
              <div className="text-sm font-bold text-foreground">Time to Mitigate by Product</div>
              <div className="text-xs mt-0.5 text-muted-foreground">Total hours from impact start to mitigation, per product</div>
            </div>
            <span className={CARD_BADGE}>Mitigate</span>
          </div>
          <PlotlyChart data={charts.downtime.data} layout={charts.downtime.layout} className="h-70" />
        </div>
      </div>

      {/* Chart Row 2 */}
      <div className="grid grid-cols-2 gap-4 mb-4">
        <div className="border border-border rounded-2xl overflow-hidden bg-card shadow-xs">
          <div className={CARD_HEAD}>
            <div>
              <div className="text-sm font-bold text-foreground">Incidents by Product</div>
              <div className="text-xs mt-0.5 text-muted-foreground">Volume concentration by product area</div>
            </div>
            <span className={CARD_BADGE}>Volume</span>
          </div>
          <PlotlyChart data={charts.productVol.data} layout={charts.productVol.layout} className="h-80" />
        </div>
        <div className="border border-border rounded-2xl overflow-hidden bg-card shadow-xs">
          <div className={CARD_HEAD}>
            <div>
              <div className="text-sm font-bold text-foreground">Root Cause Categories</div>
              <div className="text-xs mt-0.5 text-muted-foreground">Share of incidents per root-cause category</div>
            </div>
            <span className={CARD_BADGE}>Root Cause</span>
          </div>
          <PlotlyChart data={charts.causes.data} layout={charts.causes.layout} className="h-80" />
        </div>
      </div>

      <BreakdownTable incidents={singleApp} />

      <IncidentLog
        incidents={singleApp}
        title="Incident Log"
        subtitle="All incidents matching current filters"
        productHeader="Product"
      />

      {/* ── Multi-Application ── */}
      {multiApp.length > 0 && (
        <>
          <MultiAppDivider />

          <div className="grid grid-cols-4 gap-4 mb-6">
            <KpiCard accent="accent">
              <div className="w-8 h-8 rounded-lg flex items-center justify-center mb-3 bg-[rgba(214,106,6,0.10)] dark:bg-[rgba(214,106,6,0.18)]">
                <svg className="w-4 h-4 text-[#d66a06]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z" />
                </svg>
              </div>
              <div className="text-xs font-bold uppercase tracking-wide mb-1 text-muted-foreground">Total Incidents</div>
              <div className="text-4xl font-bold tabular-nums leading-none text-foreground">{maTotal}</div>
              <div className="flex justify-between mt-2 text-xs text-muted-foreground">
                <span>Multi-app</span>
                <span className="font-bold text-[#dc2626]">{maP1Count} P1s</span>
              </div>
            </KpiCard>
            <KpiCard accent="blue">
              <div className="w-8 h-8 rounded-lg flex items-center justify-center mb-3 bg-[rgba(59,130,246,0.12)] dark:bg-[rgba(59,130,246,0.18)]">
                <svg className="w-4 h-4 text-[#3b82f6]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <circle cx="12" cy="12" r="10" /><polyline points="12 6 12 12 16 14" />
                </svg>
              </div>
              <div className="text-xs font-bold uppercase tracking-wide mb-1 text-muted-foreground">Total Hours to Mitigate</div>
              <div className="text-4xl font-bold tabular-nums leading-none text-foreground">{maTotalHrs.toFixed(0)}</div>
              <div className="mt-2 text-xs text-muted-foreground">Cumulative duration</div>
            </KpiCard>
            <KpiCard accent="green">
              <div className="w-8 h-8 rounded-lg flex items-center justify-center mb-3 bg-[rgba(22,163,74,0.12)] dark:bg-[rgba(22,163,74,0.18)]">
                <svg className="w-4 h-4 text-[#16a34a]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" /><polyline points="22 4 12 14.01 9 11.01" />
                </svg>
              </div>
              <div className="text-xs font-bold uppercase tracking-wide mb-1 text-muted-foreground">Alert Coverage</div>
              <div className="text-4xl font-bold tabular-nums leading-none text-foreground">{maAlertPct}%</div>
              <div className="flex justify-between mt-2 text-xs text-muted-foreground">
                <span>Alerts triggered</span>
                <span className={`font-bold ${maAlertPct >= 70 ? 'text-[#16a34a]' : 'text-[#d97706]'}`}>
                  {maAlertPct >= 70 ? 'Good' : 'Needs work'}
                </span>
              </div>
            </KpiCard>
            <KpiCard accent="warn">
              <div className="w-8 h-8 rounded-lg flex items-center justify-center mb-3 bg-[rgba(217,119,6,0.12)] dark:bg-[rgba(217,119,6,0.18)]">
                <svg className="w-4 h-4 text-[#d97706]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
                  <line x1="12" y1="9" x2="12" y2="13" /><line x1="12" y1="17" x2="12.01" y2="17" />
                </svg>
              </div>
              <div className="text-xs font-bold uppercase tracking-wide mb-1 text-muted-foreground">Internal (DAS)</div>
              <div className="text-4xl font-bold tabular-nums leading-none text-foreground">{maDasCausedPct}%</div>
              <div className="mt-2 text-xs text-muted-foreground">DAS-caused incidents</div>
            </KpiCard>
          </div>

          <div className="grid grid-cols-2 gap-4 mb-4">
            <div className="border border-border rounded-2xl overflow-hidden bg-card shadow-xs">
              <div className={CARD_HEAD}>
                <div>
                  <div className="text-sm font-bold text-foreground">Incidents by Month</div>
                  <div className="text-xs mt-0.5 text-muted-foreground">Multi-app, last 12 months, whatever range is selected</div>
                </div>
                <span className={CARD_BADGE}>Last 12 months</span>
              </div>
              <PlotlyChart data={maCharts.monthly.data} layout={maCharts.monthly.layout} className="h-70" />
            </div>
            <div className="border border-border rounded-2xl overflow-hidden bg-card shadow-xs">
              <div className={CARD_HEAD}>
                <div>
                  <div className="text-sm font-bold text-foreground">Time to Mitigate by Product Pairing</div>
                  <div className="text-xs mt-0.5 text-muted-foreground">Total hours from impact start to mitigation, per pairing</div>
                </div>
                <span className={CARD_BADGE}>Mitigate</span>
              </div>
              <PlotlyChart data={maCharts.downtime.data} layout={maCharts.downtime.layout} className="h-70" />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4 mb-4">
            <div className="border border-border rounded-2xl overflow-hidden bg-card shadow-xs">
              <div className={CARD_HEAD}>
                <div>
                  <div className="text-sm font-bold text-foreground">Incidents by Product Pairing</div>
                  <div className="text-xs mt-0.5 text-muted-foreground">Volume by product combination</div>
                </div>
                <span className={CARD_BADGE}>Volume</span>
              </div>
              <PlotlyChart data={maCharts.productVol.data} layout={maCharts.productVol.layout} className="h-80" />
            </div>
            <div className="border border-border rounded-2xl overflow-hidden bg-card shadow-xs">
              <div className={CARD_HEAD}>
                <div>
                  <div className="text-sm font-bold text-foreground">Root Cause Categories</div>
                  <div className="text-xs mt-0.5 text-muted-foreground">Share of multi-app incidents per root-cause category</div>
                </div>
                <span className={CARD_BADGE}>Root Cause</span>
              </div>
              <PlotlyChart data={maCharts.causes.data} layout={maCharts.causes.layout} className="h-80" />
            </div>
          </div>

          <BreakdownTable incidents={multiApp} />

          <IncidentLog
            incidents={multiApp}
            title="Multi-App Incident Log"
            subtitle="All multi-application incidents matching current filters"
            productHeader="Products Affected"
          />
        </>
      )}
    </div>
  );
}
