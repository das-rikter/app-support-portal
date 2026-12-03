import { durationMs } from '@/lib/incidentMetrics';
import { zonedParts } from '@/lib/reportingTimezone';
import type { Incident } from '@/types/incident';

export function isMultiApp(product: string): boolean {
  return product.includes('&') || product.includes(',');
}

export function formatMinutes(minutes: number): string {
  if (!minutes) return '-';
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${h}:${m.toString().padStart(2, '0')}`;
}

export const MONTH_ORDER: string[] = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

export function getProducts(data: Incident[]): string[] {
  return [...new Set(data.map((d) => d.product))].sort();
}

// ---------------------------------------------------------------------------
// Incident date and duration helpers. These replace the old derived
// date / downtime / outage fields and read the lifecycle timestamps directly.
// ---------------------------------------------------------------------------

// Calendar grouping (year, month, date label) uses the REPORTING time zone
// (America/Phoenix, lib/reportingTimezone.ts), not UTC and not the viewer's
// browser, so every viewer sees the same months. Example: a 6:30 PM Phoenix
// incident on Jan 31 is already Feb 1 in UTC, but it is counted in January.
type HasImpactStart = Pick<Incident, 'impactStart'>;

export function incidentYear(inc: HasImpactStart): string {
  return String(zonedParts(new Date(inc.impactStart)).year);
}

/** Short month name ("Jan".."Dec") of impactStart in Phoenix time. */
export function incidentMonth(inc: HasImpactStart): string {
  return MONTH_ORDER[zonedParts(new Date(inc.impactStart)).month - 1] ?? '';
}

/** Phoenix "YYYY-MM-DD" of impactStart, for table display. */
export function incidentDateLabel(inc: HasImpactStart): string {
  const p = zonedParts(new Date(inc.impactStart));
  return `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`;
}

/** impactStart as epoch milliseconds, for sorting. */
export function incidentTime(inc: HasImpactStart): number {
  return new Date(inc.impactStart).getTime();
}

// Whole minutes from impactStart to `end`. Returns 0 when `end` is missing
// (incident still open) or not after impactStart, so chart totals never go
// negative. The MTTX metric cards use lib/incidentMetrics.ts instead, which
// keeps and flags negative values.
function minutesFromImpact(inc: HasImpactStart, end: string | null): number {
  const ms = durationMs(inc.impactStart, end);
  return ms !== null && ms > 0 ? Math.floor(ms / 60000) : 0;
}

/** "Downtime": impact start -> mitigated (user impact ended), in minutes. 0 if open. */
export function downtimeMinutes(inc: Pick<Incident, 'impactStart' | 'mitigatedAt'>): number {
  return minutesFromImpact(inc, inc.mitigatedAt);
}

/** "Outage": impact start -> resolved (incident closed), in minutes. 0 if open. */
export function outageMinutes(inc: Pick<Incident, 'impactStart' | 'resolvedAt'>): number {
  return minutesFromImpact(inc, inc.resolvedAt);
}

export function getMonths(data: Incident[]): string[] {
  return [...new Set(data.map(incidentMonth).filter(Boolean))].sort(
    (a, b) => MONTH_ORDER.indexOf(a) - MONTH_ORDER.indexOf(b)
  );
}

export function getYears(data: Incident[]): string[] {
  return [...new Set(data.map(incidentYear))].sort();
}

export const CHART_COLORS = {
  o: '#d66a06',
  o2: '#f1a24b',
  o3: '#f5c78a',
  b: '#3b82f6',
  b2: '#60a5fa',
  b3: '#93c5fd',
  g: '#16a34a',
  r: '#dc2626',
  y: '#d97706',
  p: '#8b5cf6',
} as const;

export function chartBase(extraMargin: Record<string, number> = {}): object {
  return {
    paper_bgcolor: 'rgba(0,0,0,0)',
    plot_bgcolor: 'rgba(0,0,0,0)',
    font: { family: 'inherit', color: 'var(--id-text)', size: 12 },
    margin: { l: 20, r: 20, t: 10, b: 40, ...extraMargin },
    xaxis: {
      gridcolor: 'var(--id-border)',
      tickfont: { color: 'var(--id-text)' },
      zeroline: false,
    },
    yaxis: {
      gridcolor: 'var(--id-border)',
      tickfont: { color: 'var(--id-text)' },
      zeroline: false,
    },
    showlegend: false,
  };
}

export const PLOTLY_CONFIG = { displayModeBar: false, responsive: true };
