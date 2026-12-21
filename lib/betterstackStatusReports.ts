// Better Stack status page report -> portal incident. Pure functions only (no
// fetch, no database), so the rules can be unit tested. The sync that calls
// them is lib/betterstackSync.ts.
//
// Rules (decided by Cameron, 2026-12-14):
// - Every manual report becomes one incident; maintenance reports are releases
//   and are skipped. Reports before SYNC_START are skipped (already imported).
// - Product = the status page section of each affected component, renamed the
//   same way the Excel import renames products. Several products = one
//   multi-app incident ("CDXP, SMRM").
// - Impact start = the report's start, tagged "estimated" (the real start is
//   entered later). Resolved = when the report first had every component
//   resolved, tagged "betterstack".
// - Better Stack can't know detection method, cause or root-cause category, so
//   every synced incident starts with needsTriage = true.

import { PRODUCT_ALIASES } from "@/lib/incidentImport";
import { DEFAULT_ROOT_CAUSE_CATEGORY } from "@/lib/rootCauseCategories";
import { zonedTimeToInstant } from "@/lib/reportingTimezone";
import type { IncidentRow } from "@/db/schema";

/** Reports starting before this are skipped: Dec 8, 2026 00:00 Phoenix (the Excel log covers earlier ones). */
export const SYNC_START = zonedTimeToInstant(2026, 12, 8);

export type Severity = "P1" | "P2" | "P3" | "P4";

/** The parts of a status report the sync uses (from the Better Stack API). */
export interface StatusReport {
  id: string;
  title: string;
  reportType: string;     // "manual" | "maintenance" | "automatic"
  startsAt: string;       // ISO
  aggregateState: string; // "resolved" | "degraded" | "downtime" | "maintenance"
  resourceIds: string[];  // affected status page components
}

/** One status update on a report: when it was published and each component's status then. */
export interface StatusUpdate {
  publishedAt: string; // ISO
  affected: { resourceId: string; status: string }[];
}

// Words the team puts in front of a title as the incident moves on, e.g.
// "Postmortem - P2 - CDXP: ...", "CLOSED - ...", "Open/Closed - ...".
const STAGE_PREFIX = /^(postmortem|closed|open\/closed|open|downgrade|downgraded|resolved|update|updated)\s*[-–:]\s*/i;
// "P2 - ", "P2: ", "P2 " at the start.
const SEVERITY_PREFIX = /^p([1-4])\b\s*[-–:]?\s*/i;

/** Strips stage words and the P-level from a title, and returns the P-level if there was one. */
export function parseReportTitle(raw: string): { title: string; severity: Severity | null } {
  let title = raw.trim();
  let severity: Severity | null = null;
  // Prefixes can come in any order ("CLOSED - P1 - ..."), so strip until nothing changes.
  for (;;) {
    const stage = title.match(STAGE_PREFIX);
    if (stage) { title = title.slice(stage[0].length); continue; }
    const sev = title.match(SEVERITY_PREFIX);
    if (sev) {
      severity ??= `P${sev[1]}` as Severity;
      title = title.slice(sev[0].length);
      continue;
    }
    break;
  }
  return { title: title.trim() || raw.trim(), severity };
}

/** Status page section name -> portal product name (same renames as the Excel import). */
export function sectionToProduct(sectionName: string): string {
  const name = sectionName.trim();
  return PRODUCT_ALIASES[name.toLowerCase()] ?? name;
}

/**
 * Products affected by a report, in component order, without repeats, joined
 * with ", " (the multi-app format). Components with no known section are skipped.
 */
export function reportProducts(resourceIds: string[], sectionByResource: Map<string, string>): string {
  const products: string[] = [];
  for (const id of resourceIds) {
    const section = sectionByResource.get(id);
    if (!section) continue;
    const product = sectionToProduct(section);
    if (!products.includes(product)) products.push(product);
  }
  return products.join(", ");
}

/** "outage" if any component was ever marked downtime, otherwise "degraded". */
export function impactLevelFromUpdates(updates: StatusUpdate[]): "outage" | "degraded" {
  return updates.some((u) => u.affected.some((a) => a.status === "downtime")) ? "outage" : "degraded";
}

/**
 * When the report first had every component resolved, or null if it isn't
 * resolved. Uses the first such update, not the last: a report can be marked
 * resolved while the team keeps monitoring, and later updates (a postmortem
 * note) would otherwise move the time each sync.
 */
export function resolvedAtFromUpdates(report: StatusReport, updates: StatusUpdate[]): string | null {
  if (report.aggregateState !== "resolved") return null;
  const ordered = [...updates].sort((a, b) => Date.parse(a.publishedAt) - Date.parse(b.publishedAt));
  // Each update can list only some components, so carry the latest status of each forward.
  const status = new Map<string, string>();
  for (const update of ordered) {
    for (const a of update.affected) status.set(a.resourceId, a.status);
    if (status.size > 0 && [...status.values()].every((s) => s === "resolved")) return update.publishedAt;
  }
  // Resolved without any update saying so (shouldn't happen): use the last update.
  return ordered.at(-1)?.publishedAt ?? null;
}

/** Whether the sync should create an incident for this report. */
export function shouldCreateIncident(report: StatusReport, ignoredIds: Set<string>, start: Date = SYNC_START): boolean {
  return report.reportType === "manual"
    && Date.parse(report.startsAt) >= start.getTime()
    && !ignoredIds.has(report.id);
}

/** A new incident row for a status report. */
export function statusReportToIncident(
  report: StatusReport,
  updates: StatusUpdate[],
  sectionByResource: Map<string, string>,
): Omit<IncidentRow, "id" | "createdAt" | "updatedAt"> {
  const { title, severity } = parseReportTitle(report.title);
  const resolvedAt = resolvedAtFromUpdates(report, updates);
  return {
    product: reportProducts(report.resourceIds, sectionByResource) || "Unknown",
    function: "",
    owner: "",
    lead: "",
    severity: severity ?? "P4", // missing P-level: lowest severity, and needsTriage flags it
    title,
    impactStart: new Date(report.startsAt),
    detectedAt: null,
    acknowledgedAt: null,
    engagedAt: null,
    mitigatedAt: null,
    resolvedAt: resolvedAt ? new Date(resolvedAt) : null,
    impactStartSource: "estimated",
    detectedSource: "manual",
    acknowledgedSource: "manual",
    engagedSource: "manual",
    mitigatedSource: "manual",
    resolvedSource: resolvedAt ? "betterstack" : "manual",
    audience: "external", // the status page is customer-facing
    impactLevel: impactLevelFromUpdates(updates),
    detectionMethod: "unknown",
    detectionDetail: "",
    cause: "",
    rootCauseCategory: DEFAULT_ROOT_CAUSE_CATEGORY,
    vendor: "",
    dasCaused: false,
    deployTriggered: null,
    recurring: false,
    relatedIncidentId: null,
    postmortemUrl: "",
    betterstackReportId: report.id,
    needsTriage: true,
  };
}
