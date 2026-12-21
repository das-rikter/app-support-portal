// Creates portal incidents from Better Stack status page reports, and fills
// Resolved when a report is resolved. Server only (fetch + database). The rules
// live in lib/betterstackStatusReports.ts; this file only moves data.
//
// Safe to run at the same time from two places (page open + Sync button): the
// insert skips a report that already has an incident (unique report id), and
// Resolved is only set while it is still empty, so a typed time is never overwritten.

import { db } from "@/db";
import { betterstackIgnoredReports, incidents } from "@/db/schema";
import {
  resolvedAtFromUpdates,
  shouldCreateIncident,
  statusReportToIncident,
  type StatusReport,
  type StatusUpdate,
} from "@/lib/betterstackStatusReports";
import { and, eq, isNotNull, isNull } from "drizzle-orm";
import { z } from "zod";

/** status.digitalairstrike.io */
export const STATUS_PAGE_ID = "169272";
const BASE = `https://uptime.betterstack.com/api/v2/status-pages/${STATUS_PAGE_ID}`;
const MAX_PAGES = 50; // 50 reports a page; stops a runaway loop if pagination misbehaves

export interface SyncResult {
  created: number;  // new incidents
  resolved: number; // open incidents whose report is now resolved
}

const Page = z.object({
  data: z.array(z.object({ id: z.string(), attributes: z.record(z.string(), z.unknown()) })),
  pagination: z.object({ next: z.string().nullable().optional() }).optional(),
});

const Affected = z.array(z.object({ status_page_resource_id: z.coerce.string(), status: z.string() })).catch([]);

const ReportAttrs = z.object({
  title: z.string(),
  report_type: z.string(),
  starts_at: z.string(),
  aggregate_state: z.string(),
  affected_resources: Affected,
});
const UpdateAttrs = z.object({ published_at: z.string(), affected_resources: Affected });
const ResourceAttrs = z.object({ status_page_section_id: z.coerce.string().nullable().catch(null) });
const SectionAttrs = z.object({ name: z.string().catch("") });

/** Every item of a paginated Better Stack list, parsed with `attrs`. */
async function fetchAll<T extends z.ZodType>(path: string, apiKey: string, attrs: T) {
  const items: { id: string; attributes: z.infer<T> }[] = [];
  let url: string | null = `${BASE}${path}`;
  for (let page = 0; url && page < MAX_PAGES; page++) {
    const res: Response = await fetch(url, {
      headers: { Authorization: `Bearer ${apiKey}` },
      cache: "no-store", // always ask Better Stack; never serve a cached list
    });
    if (!res.ok) throw new Error(`Better Stack API error ${res.status} on ${path}`);
    const body = Page.parse(await res.json());
    for (const item of body.data) items.push({ id: item.id, attributes: attrs.parse(item.attributes) });
    url = body.pagination?.next ?? null;
  }
  return items;
}

async function fetchReports(apiKey: string): Promise<StatusReport[]> {
  const items = await fetchAll("/status-reports", apiKey, ReportAttrs);
  return items.map(({ id, attributes: a }) => ({
    id,
    title: a.title,
    reportType: a.report_type,
    startsAt: a.starts_at,
    aggregateState: a.aggregate_state,
    resourceIds: a.affected_resources.map((r) => r.status_page_resource_id),
  }));
}

async function fetchUpdates(reportId: string, apiKey: string): Promise<StatusUpdate[]> {
  const items = await fetchAll(`/status-reports/${reportId}/status-updates`, apiKey, UpdateAttrs);
  return items.map(({ attributes: a }) => ({
    publishedAt: a.published_at,
    affected: a.affected_resources.map((r) => ({ resourceId: r.status_page_resource_id, status: r.status })),
  }));
}

/** Component id -> section name, for the product lookup. */
async function fetchSectionByResource(apiKey: string): Promise<Map<string, string>> {
  const [resources, sections] = await Promise.all([
    fetchAll("/resources", apiKey, ResourceAttrs),
    fetchAll("/sections", apiKey, SectionAttrs),
  ]);
  const sectionName = new Map(sections.map((s) => [s.id, s.attributes.name]));
  const result = new Map<string, string>();
  for (const r of resources) {
    const name = r.attributes.status_page_section_id ? sectionName.get(r.attributes.status_page_section_id) : undefined;
    if (name) result.set(r.id, name);
  }
  return result;
}

export async function syncStatusReports(apiKey: string): Promise<SyncResult> {
  const [reports, ignoredRows, linked] = await Promise.all([
    fetchReports(apiKey),
    db.select({ reportId: betterstackIgnoredReports.reportId }).from(betterstackIgnoredReports),
    db.select({ id: incidents.id, reportId: incidents.betterstackReportId, resolvedAt: incidents.resolvedAt })
      .from(incidents).where(isNotNull(incidents.betterstackReportId)),
  ]);
  const ignored = new Set(ignoredRows.map((r) => r.reportId));
  const byReport = new Map(linked.map((l) => [l.reportId!, l]));

  // New reports, and linked incidents still open in the portal whose report is now resolved.
  const toCreate = reports.filter((r) => !byReport.has(r.id) && shouldCreateIncident(r, ignored));
  const toResolve = reports.filter((r) => {
    const incident = byReport.get(r.id);
    return incident && incident.resolvedAt === null && r.aggregateState === "resolved";
  });

  const result: SyncResult = { created: 0, resolved: 0 };
  if (toCreate.length === 0 && toResolve.length === 0) return result;

  const sectionByResource = toCreate.length > 0 ? await fetchSectionByResource(apiKey) : new Map<string, string>();

  // One report at a time: there are only ever a few, and it keeps the API load low.
  for (const report of toCreate) {
    const updates = await fetchUpdates(report.id, apiKey);
    const inserted = await db.insert(incidents)
      .values(statusReportToIncident(report, updates, sectionByResource))
      .onConflictDoNothing({ target: incidents.betterstackReportId })
      .returning({ id: incidents.id });
    result.created += inserted.length;
  }

  for (const report of toResolve) {
    const resolvedAt = resolvedAtFromUpdates(report, await fetchUpdates(report.id, apiKey));
    if (!resolvedAt) continue;
    const updated = await db.update(incidents)
      .set({ resolvedAt: new Date(resolvedAt), resolvedSource: "betterstack", updatedAt: new Date() })
      .where(and(eq(incidents.betterstackReportId, report.id), isNull(incidents.resolvedAt)))
      .returning({ id: incidents.id });
    result.resolved += updated.length;
  }

  return result;
}
