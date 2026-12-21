import { describe, expect, it } from "vitest";
import { getRange } from "./dateRanges";
import { groupIncidents, monthLabel, monthlyBreakdown } from "./incidentReporting";
import type { Incident } from "@/types/incident";

// Not Phoenix on purpose: month buckets must still use America/Phoenix.
process.env.TZ = "Asia/Tokyo";

const H = 60 * 60 * 1000;

// Minimal incident: impact start plus optional hours-to-mitigate / hours-to-resolve.
function inc(impactStart: string, over: Partial<Incident> = {}, mitigateH?: number, resolveH?: number): Incident {
  const t = new Date(impactStart).getTime();
  return {
    product: "App A", function: "", owner: "", lead: "", severity: "P2", title: "t",
    impactStart,
    detectedAt: null, acknowledgedAt: null, engagedAt: null,
    mitigatedAt: mitigateH == null ? null : new Date(t + mitigateH * H).toISOString(),
    resolvedAt: resolveH == null ? null : new Date(t + resolveH * H).toISOString(),
    impactStartSource: "manual", detectedSource: "manual", acknowledgedSource: "manual",
    engagedSource: "manual", mitigatedSource: "manual", resolvedSource: "manual",
    audience: "external", impactLevel: "outage", detectionMethod: "datadog", detectionDetail: "",
    cause: "", rootCauseCategory: "unknown", vendor: "", dasCaused: false, deployTriggered: null,
    recurring: false, relatedIncidentId: null, postmortemUrl: "", alerted: true,
    betterstackReportId: null, needsTriage: false,
    ...over,
  };
}

describe("groupIncidents", () => {
  const list = [
    inc("2026-03-01T12:00:00.000Z", { cause: "DNS" }, 1, 2),
    inc("2026-03-02T12:00:00.000Z", { cause: "DNS" }, 3, 4),
    inc("2026-03-03T12:00:00.000Z", { cause: "Disk space" }, 2),
    inc("2026-03-04T12:00:00.000Z", { cause: "  " }),
  ];
  it("counts per group, most first, with blank causes labeled", () => {
    const rows = groupIncidents(list, "cause");
    expect(rows.map((r) => [r.group, r.count])).toEqual([
      ["DNS", 2],
      ["(not recorded)", 1],
      ["Disk space", 1],
    ]);
  });
  it("summarizes time to mitigate and resolve per group (n excludes open incidents)", () => {
    const dns = groupIncidents(list, "cause")[0];
    expect(dns.timeToMitigate.median).toBe(2 * H);
    expect(dns.timeToResolve.n).toBe(2);
    const disk = groupIncidents(list, "cause").find((r) => r.group === "Disk space")!;
    expect(disk.timeToMitigate.n).toBe(1);
    expect(disk.timeToResolve.n).toBe(0);
  });
  it("labels root-cause categories from the list passed in (value if missing)", () => {
    const cats = [{ value: "change", label: "Change", description: "", sortOrder: 10, active: true }];
    const list2 = [
      inc("2026-03-01T12:00:00.000Z", { rootCauseCategory: "change" }),
      inc("2026-03-02T12:00:00.000Z", { rootCauseCategory: "network" }),
    ];
    expect(groupIncidents(list2, "rootCauseCategory", cats).map((r) => r.group)).toEqual(["Change", "network"]);
  });
  it("labels boolean dimensions in words", () => {
    const rows = groupIncidents([inc("2026-03-01T12:00:00.000Z", { recurring: true })], "recurring");
    expect(rows[0].group).toBe("Recurring");
  });
});

describe("groupIncidents by product", () => {
  it("a multi-app incident appears in each product's row", () => {
    const rows = groupIncidents([
      inc("2026-03-01T12:00:00.000Z", { product: "CDXP, SMRM" }),
      inc("2026-03-02T12:00:00.000Z", { product: "CDXP" }),
    ], "product");
    expect(rows.map((r) => [r.group, r.count])).toEqual([["CDXP", 2], ["SMRM", 1]]);
  });
});

describe("monthlyBreakdown", () => {
  const range = getRange("custom", new Date(), { start: "2026-01-01", end: "2026-03-31" });
  const list = [
    inc("2026-02-01T01:30:00.000Z", {}, undefined, 2), // 18:30 Jan 31 Phoenix -> January
    inc("2026-03-05T12:00:00.000Z", {}, undefined, 4),
    inc("2026-03-06T12:00:00.000Z"),
  ];
  it("lists every month, empty ones included, in Phoenix months", () => {
    const rows = monthlyBreakdown(list, range);
    expect(rows.map((r) => [r.month, r.count])).toEqual([
      ["2026-01", 1],
      ["2026-02", 0],
      ["2026-03", 2],
    ]);
  });
  it("formats month labels", () => {
    expect(monthLabel("2026-09")).toBe("Sep 2026");
  });
});
