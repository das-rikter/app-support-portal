import { describe, expect, it } from "vitest";
import {
  affectsProduct, downtimeMinutes, getProducts, incidentDateLabel, incidentMonth, incidentProducts,
  incidentYear, isMultiApp, outageMinutes, sumByProduct,
} from "./incidentUtils";
import type { Incident } from "@/types/incident";

// Grouping uses the REPORTING time zone (America/Phoenix), whatever the
// machine's zone is. Run as if in Tokyo to prove it.
process.env.TZ = "Asia/Tokyo";

describe("Phoenix calendar grouping", () => {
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

describe("multi-app incidents (products separated by commas)", () => {
  const multi = { product: "CDXP, SMRM , Power Text" } as Incident;
  const single = { product: "CDXP" } as Incident;

  it("splits, trims and de-duplicates the product list", () => {
    expect(incidentProducts(multi.product)).toEqual(["CDXP", "SMRM", "Power Text"]);
    expect(incidentProducts("CDXP, CDXP, ")).toEqual(["CDXP"]);
    expect(incidentProducts("")).toEqual([]);
  });

  it("only a comma separates products ('&' is part of a name)", () => {
    expect(isMultiApp(multi.product)).toBe(true);
    expect(isMultiApp("Consumer Data & Experience Platform")).toBe(false);
  });

  it("matches the product filter for each affected product", () => {
    expect(affectsProduct(multi, "SMRM")).toBe(true);
    expect(affectsProduct(multi, "SM")).toBe(false); // whole names only
  });

  it("counts a multi-app incident toward each product, once per product", () => {
    expect(sumByProduct([multi, single])).toEqual({ CDXP: 2, SMRM: 1, "Power Text": 1 });
    expect(sumByProduct([multi], () => 1.5)).toEqual({ CDXP: 1.5, SMRM: 1.5, "Power Text": 1.5 });
  });

  it("lists individual products for the filter dropdown", () => {
    expect(getProducts([multi, single])).toEqual(["CDXP", "Power Text", "SMRM"]);
  });
});
