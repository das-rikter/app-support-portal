// Incident metrics. Everything here is a pure function: no React, no database.
// Durations are always computed from the lifecycle timestamps, never stored.
//
//   MTTD               = detectedAt     - impactStart
//   MTTA               = acknowledgedAt - detectedAt
//   Time to engage     = engagedAt      - acknowledgedAt
//   Time to mitigate   = mitigatedAt    - impactStart
//   Time to resolve    = resolvedAt     - impactStart
//
// Do not label anything plain "MTTR": the name is ambiguous.

/** The six lifecycle timestamps as ISO strings. null/undefined = open or unknown. */
export interface IncidentTimestamps {
  impactStart: string | null | undefined;
  detectedAt: string | null | undefined;
  acknowledgedAt: string | null | undefined;
  engagedAt: string | null | undefined;
  mitigatedAt: string | null | undefined;
  resolvedAt: string | null | undefined;
}

/** Durations in milliseconds. null when either end is missing. May be negative. */
export interface IncidentDurations {
  mttd: number | null;
  mtta: number | null;
  timeToEngage: number | null;
  timeToMitigate: number | null;
  timeToResolve: number | null;
}

// to - from in milliseconds, or null if either value is missing or not a valid date.
// A negative result is kept on purpose: it means the timestamps are out of order,
// and the metrics layer flags it instead of silently dropping it.
export function durationMs(
  from: string | null | undefined,
  to: string | null | undefined
): number | null {
  if (!from || !to) return null;
  const a = new Date(from).getTime();
  const b = new Date(to).getTime();
  if (Number.isNaN(a) || Number.isNaN(b)) return null;
  return b - a;
}

export function getIncidentDurations(t: IncidentTimestamps): IncidentDurations {
  return {
    mttd: durationMs(t.impactStart, t.detectedAt),
    mtta: durationMs(t.detectedAt, t.acknowledgedAt),
    timeToEngage: durationMs(t.acknowledgedAt, t.engagedAt),
    timeToMitigate: durationMs(t.impactStart, t.mitigatedAt),
    timeToResolve: durationMs(t.impactStart, t.resolvedAt),
  };
}

// Order checks from the plan. Each only applies when BOTH values are present.
// These are WARNINGS, not errors: impactStart is often an estimate, so the form
// still saves. Kept as a plain function (no Zod) so it could become blocking later.
const ORDER_CHECKS: { later: keyof IncidentTimestamps; earlier: keyof IncidentTimestamps; message: string }[] = [
  { later: "detectedAt", earlier: "impactStart", message: "Detected is before impact start." },
  { later: "acknowledgedAt", earlier: "detectedAt", message: "Acknowledged is before detected." },
  { later: "engagedAt", earlier: "acknowledgedAt", message: "Engaged is before acknowledged." },
  { later: "mitigatedAt", earlier: "impactStart", message: "Mitigated is before impact start." },
  { later: "resolvedAt", earlier: "mitigatedAt", message: "Resolved is before mitigated." },
];

export function getTimestampOrderWarnings(t: IncidentTimestamps): string[] {
  const warnings: string[] = [];
  for (const check of ORDER_CHECKS) {
    const diff = durationMs(t[check.earlier], t[check.later]);
    if (diff !== null && diff < 0) warnings.push(check.message);
  }
  return warnings;
}

// The timestamps that come before the step they should follow (the "later" side
// of each failed order check), so a table can highlight the cell to fix.
export function getOutOfOrderFields(t: IncidentTimestamps): Set<keyof IncidentTimestamps> {
  const fields = new Set<keyof IncidentTimestamps>();
  for (const check of ORDER_CHECKS) {
    const diff = durationMs(t[check.earlier], t[check.later]);
    if (diff !== null && diff < 0) fields.add(check.later);
  }
  return fields;
}

// Human-readable duration like "4m", "1h 5m", "2d 3h 10m". Negative values get a
// leading minus so they stand out. null shows an em dash.
export function formatDurationMs(ms: number | null): string {
  if (ms === null) return "—";
  const negative = ms < 0;
  const totalMinutes = Math.floor(Math.abs(ms) / 60000);
  if (totalMinutes === 0) return negative ? "-<1m" : "<1m";
  const days = Math.floor(totalMinutes / 1440);
  const hours = Math.floor((totalMinutes % 1440) / 60);
  const minutes = totalMinutes % 60;
  const parts: string[] = [];
  if (days) parts.push(`${days}d`);
  if (hours) parts.push(`${hours}h`);
  if (minutes) parts.push(`${minutes}m`);
  return (negative ? "-" : "") + parts.join(" ");
}

// ---------------------------------------------------------------------------
// Aggregates: mean, median, p90 and n for a list of durations.
// ---------------------------------------------------------------------------

export interface MetricSummary {
  /** How many incidents had a value for this metric. Always show it next to the stats. */
  n: number;
  mean: number | null;
  median: number | null;
  p90: number | null;
  /**
   * How many of the n values are negative (timestamps out of order). They ARE
   * included in the stats above, not dropped, so the UI can flag them
   * ("check timestamps") instead of hiding a data-entry problem.
   */
  negativeCount: number;
}

export function mean(values: number[]): number | null {
  if (values.length === 0) return null;
  return values.reduce((sum, v) => sum + v, 0) / values.length;
}

// Median: middle value for an odd count, average of the two middle values for an even count.
export function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b); // copy: never mutate the caller's array
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

// Percentile by the NEAREST-RANK method (p is a whole number, 1 to 100):
//   sort ascending, rank = ceil(p / 100 * n), answer = the value at that rank.
// It always returns a value that actually exists in the data (no interpolation).
// Small-sample caution: for n < 10 the rank for p90 is n, so p90 is just the
// maximum. At n = 10 it is the 2nd-largest value, and it only starts to say much
// once n is well past 10.
// The multiplication happens before the division so whole numbers stay exact
// (0.9 * 10 can drift in floating point, 90 * 10 / 100 cannot).
export function percentileNearestRank(values: number[], p: number): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const rank = Math.ceil((p * sorted.length) / 100);
  return sorted[Math.max(1, rank) - 1];
}

// Summarize one metric. null entries (open or unknown) are excluded from every
// calculation and from n.
export function summarize(values: (number | null)[]): MetricSummary {
  const present = values.filter((v): v is number => v !== null);
  return {
    n: present.length,
    mean: mean(present),
    median: median(present),
    p90: percentileNearestRank(present, 90),
    negativeCount: present.filter((v) => v < 0).length,
  };
}

export interface IncidentMetricsSummary {
  mttd: MetricSummary;
  mtta: MetricSummary;
  timeToEngage: MetricSummary;
  timeToMitigate: MetricSummary;
  timeToResolve: MetricSummary;
}

// Summaries for all four metrics across a list of incidents (anything with the
// five timestamp fields, so the full Incident type works).
export function summarizeIncidents(incidents: IncidentTimestamps[]): IncidentMetricsSummary {
  const durations = incidents.map(getIncidentDurations);
  return {
    mttd: summarize(durations.map((d) => d.mttd)),
    mtta: summarize(durations.map((d) => d.mtta)),
    timeToEngage: summarize(durations.map((d) => d.timeToEngage)),
    timeToMitigate: summarize(durations.map((d) => d.timeToMitigate)),
    timeToResolve: summarize(durations.map((d) => d.timeToResolve)),
  };
}
