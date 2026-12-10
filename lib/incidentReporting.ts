// Reporting helpers for the Incident Tracking Overview (Breakdown table and the
// monthly chart). Pure functions: no React, no database.
// Months use the reporting time zone (America/Phoenix) via lib/dateRanges.ts.
import { monthKey, monthsInRange, type DateRange } from "@/lib/dateRanges";
import { audienceLabel, detectionMethodLabel, impactLevelLabel } from "@/lib/incidentClassification";
import { getIncidentDurations, summarize, type MetricSummary } from "@/lib/incidentMetrics";
import { incidentProducts } from "@/lib/incidentUtils";
import { rootCauseLabel, type RootCauseCategoryOption } from "@/lib/rootCauseCategories";
import type { Incident } from "@/types/incident";

/** Below this n, Breakdown table numbers are greyed out (too few to compare). */
export const MIN_N = 3;

// ---------------------------------------------------------------------------
// Group by
// ---------------------------------------------------------------------------

export type GroupDimension =
  | "audience"
  | "impactLevel"
  | "rootCauseCategory"
  | "cause"
  | "detectionMethod"
  | "dasCaused"
  | "recurring"
  | "product"
  | "severity";

/**
 * Each dimension: its label and how to turn an incident into its group label(s).
 * Root-cause category labels come from the database, so the list is passed in.
 * Product returns several labels for a multi-app incident: it then counts in
 * each product's row, so the rows can add up to more than the incident count.
 */
export const GROUP_DIMENSIONS: {
  value: GroupDimension;
  label: string;
  groupOf: (inc: Incident, categories: RootCauseCategoryOption[]) => string | string[];
}[] = [
  { value: "audience", label: "Audience", groupOf: (i) => audienceLabel(i.audience) },
  { value: "impactLevel", label: "Impact level", groupOf: (i) => impactLevelLabel(i.impactLevel) },
  { value: "rootCauseCategory", label: "Root-cause category", groupOf: (i, cats) => rootCauseLabel(i.rootCauseCategory, cats) },
  { value: "cause", label: "Cause", groupOf: (i) => i.cause.trim() || "(not recorded)" },
  { value: "detectionMethod", label: "Detection method", groupOf: (i) => detectionMethodLabel(i.detectionMethod) },
  { value: "dasCaused", label: "Internally caused", groupOf: (i) => (i.dasCaused ? "Internally caused" : "Not internally caused") },
  { value: "recurring", label: "Recurring", groupOf: (i) => (i.recurring ? "Recurring" : "Not recurring") },
  { value: "product", label: "Product", groupOf: (i) => (incidentProducts(i.product).length ? incidentProducts(i.product) : "(none)") },
  { value: "severity", label: "Severity", groupOf: (i) => i.severity },
];

export interface GroupRow {
  group: string;
  count: number;
  timeToMitigate: MetricSummary;
  timeToResolve: MetricSummary;
}

/** One row per group, most incidents first (ties alphabetical). */
export function groupIncidents(
  incidents: Incident[],
  dimension: GroupDimension,
  categories: RootCauseCategoryOption[] = []
): GroupRow[] {
  const def = GROUP_DIMENSIONS.find((d) => d.value === dimension);
  if (!def) return [];
  const groups = new Map<string, Incident[]>();
  for (const inc of incidents) {
    const keys = def.groupOf(inc, categories);
    for (const key of Array.isArray(keys) ? keys : [keys]) {
      groups.set(key, [...(groups.get(key) ?? []), inc]);
    }
  }
  return [...groups.entries()]
    .map(([group, list]) => {
      const durations = list.map((i) => getIncidentDurations(i));
      return {
        group,
        count: list.length,
        timeToMitigate: summarize(durations.map((d) => d.timeToMitigate)),
        timeToResolve: summarize(durations.map((d) => d.timeToResolve)),
      };
    })
    .sort((a, b) => b.count - a.count || a.group.localeCompare(b.group));
}

// ---------------------------------------------------------------------------
// Month by month
// ---------------------------------------------------------------------------

export interface MonthRow {
  month: string; // "YYYY-MM" (Phoenix)
  label: string; // "Sep 2026"
  count: number;
}

const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function monthLabel(key: string): string {
  const [y, m] = key.split("-");
  return `${MONTH_NAMES[Number(m) - 1]} ${y}`;
}

/** Every month the range touches (empty months included, count 0), oldest first. */
export function monthlyBreakdown(incidents: Incident[], range: DateRange): MonthRow[] {
  return monthsInRange(range).map((month) => ({
    month,
    label: monthLabel(month),
    count: incidents.filter((i) => monthKey(i.impactStart) === month).length,
  }));
}
