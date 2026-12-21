import { describe, expect, it } from "vitest";
import {
  SYNC_START,
  impactLevelFromUpdates,
  parseReportTitle,
  reportProducts,
  resolvedAtFromUpdates,
  sectionToProduct,
  shouldCreateIncident,
  statusReportToIncident,
  type StatusReport,
  type StatusUpdate,
} from "./betterstackStatusReports";

// Made-up reports and titles; never real incident data.
const sections = new Map([
  ["r1", "Consumer Data & Experience Platform"],
  ["r2", "Social Media and Reputation Management"],
  ["r3", "LotVantage"],
  ["r4", "Consumer Data & Experience Platform"],
]);

const report = (over: Partial<StatusReport> = {}): StatusReport => ({
  id: "900001",
  title: "P2 - Sample Product: Widget Page Slow",
  reportType: "manual",
  startsAt: "2026-12-20T15:00:00.000Z",
  aggregateState: "resolved",
  resourceIds: ["r1"],
  ...over,
});

const update = (publishedAt: string, ...affected: [string, string][]): StatusUpdate => ({
  publishedAt,
  affected: affected.map(([resourceId, status]) => ({ resourceId, status })),
});

describe("parseReportTitle", () => {
  it("takes the P-level off the front", () => {
    expect(parseReportTitle("P2 - Sample Product: Widget Page Slow")).toEqual({ title: "Sample Product: Widget Page Slow", severity: "P2" });
  });
  it("strips stage words before the P-level, in any combination", () => {
    expect(parseReportTitle("Postmortem - P4 - Sample: Thing Broke")).toEqual({ title: "Sample: Thing Broke", severity: "P4" });
    expect(parseReportTitle("CLOSED - P1 - Sample: Thing Broke")).toEqual({ title: "Sample: Thing Broke", severity: "P1" });
    expect(parseReportTitle("Open/Closed - Sample: Thing Broke")).toEqual({ title: "Sample: Thing Broke", severity: null });
    expect(parseReportTitle("Downgrade - P3 - Sample: Thing Broke")).toEqual({ title: "Sample: Thing Broke", severity: "P3" });
  });
  it("handles the older 'P3 Sample - ...' style without a dash after the P-level", () => {
    expect(parseReportTitle("P3 Sample - Report Not Loading")).toEqual({ title: "Sample - Report Not Loading", severity: "P3" });
  });
  it("returns null severity when there is no P-level", () => {
    expect(parseReportTitle("Sample: Login Disruption")).toEqual({ title: "Sample: Login Disruption", severity: null });
  });
  it("does not treat words that start with P as a P-level", () => {
    expect(parseReportTitle("Portal Login Disruption").severity).toBeNull();
    expect(parseReportTitle("P5 - Not a real level").severity).toBeNull();
  });
  it("keeps the raw title if stripping would leave nothing", () => {
    expect(parseReportTitle("CLOSED - ").title).toBe("CLOSED -");
  });
});

describe("sectionToProduct / reportProducts", () => {
  it("renames sections the same way the Excel import renames products", () => {
    expect(sectionToProduct("Consumer Data & Experience Platform")).toBe("CDXP");
    expect(sectionToProduct("Social Media and Reputation Management")).toBe("SMRM");
    expect(sectionToProduct("LotVantage")).toBe("LotVantage");
  });
  it("joins several products with ', ' (multi-app), once each, skipping unknown components", () => {
    expect(reportProducts(["r1", "r2", "r4", "unknown"], sections)).toBe("CDXP, SMRM");
    expect(reportProducts(["unknown"], sections)).toBe("");
  });
});

describe("impactLevelFromUpdates", () => {
  it("is an outage if any component was ever down", () => {
    expect(impactLevelFromUpdates([update("2026-12-20T15:00:00Z", ["r1", "degraded"]), update("2026-12-20T16:00:00Z", ["r1", "downtime"])])).toBe("outage");
  });
  it("is degraded otherwise", () => {
    expect(impactLevelFromUpdates([update("2026-12-20T15:00:00Z", ["r1", "degraded"]), update("2026-12-20T16:00:00Z", ["r1", "resolved"])])).toBe("degraded");
  });
});

describe("resolvedAtFromUpdates", () => {
  it("is null while the report is not resolved", () => {
    expect(resolvedAtFromUpdates(report({ aggregateState: "degraded" }), [update("2026-12-20T15:00:00Z", ["r1", "degraded"])])).toBeNull();
  });
  it("uses the FIRST update that resolved everything, not a later follow-up", () => {
    const updates = [
      update("2026-12-21T09:00:00.000Z", ["r1", "resolved"]), // follow-up, listed first on purpose
      update("2026-12-20T15:00:00.000Z", ["r1", "degraded"]),
      update("2026-12-20T18:00:00.000Z", ["r1", "resolved"]),
    ];
    expect(resolvedAtFromUpdates(report(), updates)).toBe("2026-12-20T18:00:00.000Z");
  });
  it("waits until every component is resolved, carrying statuses across updates", () => {
    const updates = [
      update("2026-12-20T15:00:00.000Z", ["r1", "downtime"], ["r2", "degraded"]),
      update("2026-12-20T16:00:00.000Z", ["r1", "resolved"]),   // r2 still degraded
      update("2026-12-20T17:00:00.000Z", ["r2", "resolved"]),   // now both resolved
    ];
    expect(resolvedAtFromUpdates(report({ resourceIds: ["r1", "r2"] }), updates)).toBe("2026-12-20T17:00:00.000Z");
  });
});

describe("shouldCreateIncident", () => {
  it("skips maintenance reports, reports before the go-live date and ignored reports", () => {
    expect(shouldCreateIncident(report(), new Set())).toBe(true);
    expect(shouldCreateIncident(report({ reportType: "maintenance" }), new Set())).toBe(false);
    expect(shouldCreateIncident(report({ startsAt: "2026-12-07T14:54:00.000Z" }), new Set())).toBe(false);
    expect(shouldCreateIncident(report(), new Set(["900001"]))).toBe(false);
  });
  it("go-live is Dec 8, 2026 00:00 in Phoenix (07:00 UTC)", () => {
    expect(SYNC_START.toISOString()).toBe("2026-12-08T07:00:00.000Z");
    expect(shouldCreateIncident(report({ startsAt: "2026-12-08T06:59:00.000Z" }), new Set())).toBe(false);
    expect(shouldCreateIncident(report({ startsAt: "2026-12-08T07:00:00.000Z" }), new Set())).toBe(true);
  });
});

describe("statusReportToIncident", () => {
  it("fills what Better Stack knows and flags the rest for triage", () => {
    const row = statusReportToIncident(
      report({ resourceIds: ["r1", "r2"] }),
      [update("2026-12-20T15:00:00.000Z", ["r1", "downtime"], ["r2", "degraded"]), update("2026-12-20T18:00:00.000Z", ["r1", "resolved"], ["r2", "resolved"])],
      sections,
    );
    expect(row).toMatchObject({
      title: "Sample Product: Widget Page Slow",
      severity: "P2",
      product: "CDXP, SMRM",
      impactLevel: "outage",
      audience: "external",
      detectionMethod: "unknown",
      rootCauseCategory: "unknown",
      impactStartSource: "estimated",
      resolvedSource: "betterstack",
      betterstackReportId: "900001",
      needsTriage: true,
    });
    expect(row.impactStart.toISOString()).toBe("2026-12-20T15:00:00.000Z");
    expect(row.resolvedAt?.toISOString()).toBe("2026-12-20T18:00:00.000Z");
    expect(row.mitigatedAt).toBeNull();
  });
  it("open report, no P-level, unknown component: P4, no resolved time, product Unknown", () => {
    const row = statusReportToIncident(
      report({ title: "Sample: Something Odd", aggregateState: "degraded", resourceIds: ["nope"] }),
      [update("2026-12-20T15:00:00.000Z", ["nope", "degraded"])],
      sections,
    );
    expect(row).toMatchObject({ severity: "P4", product: "Unknown", resolvedAt: null, resolvedSource: "manual", impactLevel: "degraded" });
  });
});
