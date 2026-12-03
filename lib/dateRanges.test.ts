import { describe, expect, it } from "vitest";
import { getRange, isInRange, monthKey, monthsInRange, previousPeriod } from "./dateRanges";
import { reportingYear, zonedTimeToInstant } from "./reportingTimezone";

// Run as if the machine were in Tokyo, so these tests prove that reporting
// math uses America/Phoenix regardless of where the code runs.
process.env.TZ = "Asia/Tokyo";

// Phoenix is UTC-7 all year (no daylight saving): Phoenix midnight = 07:00 UTC.
const z = (iso: string) => new Date(iso);
const iso = (d: Date) => d.toISOString();

describe("zonedTimeToInstant", () => {
  it("Phoenix midnight is 07:00 UTC", () => {
    expect(iso(zonedTimeToInstant(2026, 3, 1))).toBe("2026-03-01T07:00:00.000Z");
  });
  it("day overflow rolls into the next month", () => {
    expect(iso(zonedTimeToInstant(2026, 3, 32))).toBe("2026-04-01T07:00:00.000Z");
  });
});

describe("getRange presets", () => {
  const now = z("2026-12-03T17:00:00.000Z"); // Dec 3, 10:00 Phoenix

  it("last 3 / 6 / 12 months start at Phoenix midnight on the same day", () => {
    expect(iso(getRange("3m", now).start)).toBe("2026-09-03T07:00:00.000Z");
    expect(iso(getRange("6m", now).start)).toBe("2026-06-03T07:00:00.000Z");
    expect(iso(getRange("12m", now).start)).toBe("2025-12-03T07:00:00.000Z");
    expect(getRange("6m", now).end).toBe(now);
  });

  it("clamps to the end of a shorter month (May 31 minus 3 months = Feb 28)", () => {
    expect(iso(getRange("3m", z("2026-05-31T19:00:00.000Z")).start)).toBe("2026-02-28T07:00:00.000Z");
  });

  it("clamps a leap day (Feb 29 2028 minus 12 months = Feb 28 2027)", () => {
    expect(iso(getRange("12m", z("2028-02-29T19:00:00.000Z")).start)).toBe("2027-02-28T07:00:00.000Z");
  });

  it("YTD starts Jan 1 00:00 Phoenix", () => {
    expect(iso(getRange("ytd", now).start)).toBe("2026-01-01T07:00:00.000Z");
  });

  it("YTD on January 1 (09:00 Phoenix) covers just that morning", () => {
    const jan1 = z("2027-01-01T16:00:00.000Z");
    const r = getRange("ytd", jan1);
    expect(iso(r.start)).toBe("2027-01-01T07:00:00.000Z");
    expect(r.end).toBe(jan1);
  });

  it("YTD at 05:00 UTC on Jan 1 is still the PREVIOUS year in Phoenix (Dec 31, 22:00)", () => {
    expect(iso(getRange("ytd", z("2027-01-01T05:00:00.000Z")).start)).toBe("2026-01-01T07:00:00.000Z");
  });
});

describe("getRange custom", () => {
  it("covers start date through the END of the end date", () => {
    const r = getRange("custom", new Date(), { start: "2026-03-01", end: "2026-03-31" });
    expect(iso(r.start)).toBe("2026-03-01T07:00:00.000Z");
    expect(iso(r.end)).toBe("2026-04-01T07:00:00.000Z");
  });
  it("a single day is allowed", () => {
    const r = getRange("custom", new Date(), { start: "2026-03-05", end: "2026-03-05" });
    expect(r.end.getTime() - r.start.getTime()).toBe(24 * 60 * 60 * 1000);
  });
  it("rejects a start after the end", () => {
    expect(() => getRange("custom", new Date(), { start: "2026-04-01", end: "2026-03-01" })).toThrow(RangeError);
  });
  it("rejects missing or impossible dates", () => {
    expect(() => getRange("custom", new Date())).toThrow(RangeError);
    expect(() => getRange("custom", new Date(), { start: "2026-02-30", end: "2026-03-01" })).toThrow(RangeError);
    expect(() => getRange("custom", new Date(), { start: "03/01/2026", end: "2026-03-31" })).toThrow(RangeError);
  });
});

describe("previousPeriod", () => {
  it("same length, ending where the range starts (March 2026 -> the 31 days before)", () => {
    const march = getRange("custom", new Date(), { start: "2026-03-01", end: "2026-03-31" });
    const prev = previousPeriod(march);
    expect(iso(prev.end)).toBe("2026-03-01T07:00:00.000Z");
    expect(iso(prev.start)).toBe("2026-01-29T07:00:00.000Z"); // 31 days earlier
  });
});

describe("isInRange (half-open)", () => {
  const march = getRange("custom", new Date(), { start: "2026-03-01", end: "2026-03-31" });
  it("includes the start, excludes the end", () => {
    expect(isInRange("2026-03-01T07:00:00.000Z", march)).toBe(true);
    expect(isInRange("2026-04-01T07:00:00.000Z", march)).toBe(false);
    expect(isInRange("2026-04-01T06:59:59.999Z", march)).toBe(true); // 23:59:59.999 on Mar 31 Phoenix
  });
});

describe("month buckets", () => {
  it("an incident at 18:30 Phoenix on Jan 31 lands in January, not February", () => {
    expect(monthKey("2027-02-01T01:30:00.000Z")).toBe("2027-01");
  });
  it("lists every month a range touches", () => {
    const r = getRange("3m", z("2026-12-03T17:00:00.000Z"));
    expect(monthsInRange(r)).toEqual(["2026-09", "2026-10", "2026-11", "2026-12"]);
  });
  it("a range ending exactly at midnight does not spill into the next month", () => {
    const march = getRange("custom", new Date(), { start: "2026-03-01", end: "2026-03-31" });
    expect(monthsInRange(march)).toEqual(["2026-03"]);
  });
});

describe("reportingYear", () => {
  it("uses the Phoenix year (05:00 UTC Jan 1 is still Dec 31 in Phoenix)", () => {
    expect(reportingYear(z("2027-01-01T05:00:00.000Z"))).toBe(2026);
  });
});
