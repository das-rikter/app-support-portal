import { describe, expect, it } from "vitest";
import { downtimeMinutes, incidentDateLabel, incidentMonth, incidentYear, outageMinutes } from "./incidentUtils";

// Grouping must use the viewer's LOCAL time zone. Pin it to Phoenix (UTC-7,
// no daylight saving) so the expected values below hold on any machine.
process.env.TZ = "America/Phoenix";

describe("local-time calendar grouping", () => {
  // 6 PM Phoenix on Jan 31 = 01:00 UTC on Feb 1.
  const lateJan31 = { impactStart: "2027-02-01T01:00:00.000Z" };

  it("puts a 6 PM Phoenix Jan 31 incident in January, not February", () => {
    expect(incidentMonth(lateJan31)).toBe("Jan");
    expect(incidentDateLabel(lateJan31)).toBe("2027-01-31");
  });

  it("puts a 6 PM Phoenix Dec 31 incident in the earlier year", () => {
    expect(incidentYear({ impactStart: "2027-01-01T01:00:00.000Z" })).toBe("2026");
  });
});

describe("downtime / outage minutes (chart totals)", () => {
  const base = { impactStart: "2026-03-10T16:00:00.000Z" };
  it("impact -> mitigated and impact -> resolved", () => {
    expect(downtimeMinutes({ ...base, mitigatedAt: "2026-03-10T16:45:00.000Z" })).toBe(45);
    expect(outageMinutes({ ...base, resolvedAt: "2026-03-10T20:00:00.000Z" })).toBe(240);
  });
  it("0 when still open", () => {
    expect(downtimeMinutes({ ...base, mitigatedAt: null })).toBe(0);
    expect(outageMinutes({ ...base, resolvedAt: null })).toBe(0);
  });
  it("0 (not negative) when out of order, so totals never shrink", () => {
    expect(outageMinutes({ ...base, resolvedAt: "2026-03-10T15:00:00.000Z" })).toBe(0);
  });
});
