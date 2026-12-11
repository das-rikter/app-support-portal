import { describe, expect, it } from "vitest";
import {
  durationMs,
  formatDurationMs,
  getIncidentDurations,
  getOutOfOrderFields,
  getTimestampOrderWarnings,
  mean,
  median,
  percentileNearestRank,
  summarize,
  summarizeIncidents,
  type IncidentTimestamps,
} from "./incidentMetrics";

// Every expected value below was worked out by hand, not copied from the code.
const MIN = 60_000;
const HOUR = 60 * MIN;

describe("durationMs", () => {
  it("handles an incident that crosses UTC midnight (22:10 -> 17:00 next day = 18h 50m)", () => {
    expect(durationMs("2026-03-20T22:10:00.000Z", "2026-03-21T17:00:00.000Z")).toBe(18 * HOUR + 50 * MIN);
  });
  it("returns null when either end is missing or invalid", () => {
    expect(durationMs(null, "2026-03-21T17:00:00.000Z")).toBeNull();
    expect(durationMs("2026-03-20T22:10:00.000Z", undefined)).toBeNull();
    expect(durationMs("not a date", "2026-03-21T17:00:00.000Z")).toBeNull();
  });
  it("keeps negative durations instead of dropping them", () => {
    expect(durationMs("2026-04-02T16:00:00.000Z", "2026-04-02T15:00:00.000Z")).toBe(-HOUR);
  });
});

describe("median", () => {
  it("odd count: middle value, input order does not matter", () => expect(median([3, 1, 2])).toBe(2));
  it("even count: average of the two middle values", () => expect(median([4, 1, 3, 2])).toBe(2.5));
  it("single sample", () => expect(median([7])).toBe(7));
  it("no samples", () => expect(median([])).toBeNull());
  it("does not reorder the caller's array", () => {
    const input = [3, 1, 2];
    median(input);
    expect(input).toEqual([3, 1, 2]);
  });
});

describe("percentileNearestRank (p90)", () => {
  const upTo = (n: number) => Array.from({ length: n }, (_, i) => i + 1);
  it("n = 9: rank ceil(8.1) = 9, so p90 is the maximum", () => expect(percentileNearestRank(upTo(9), 90)).toBe(9));
  it("n = 10: rank ceil(9.0) = 9, so p90 is the 2nd-largest, NOT the max", () =>
    expect(percentileNearestRank(upTo(10), 90)).toBe(9));
  it("n = 11: rank ceil(9.9) = 10", () => expect(percentileNearestRank(upTo(11), 90)).toBe(10));
  it("n = 20: rank 18", () => expect(percentileNearestRank(upTo(20), 90)).toBe(18));
  it("single sample", () => expect(percentileNearestRank([5], 90)).toBe(5));
  it("no samples", () => expect(percentileNearestRank([], 90)).toBeNull());
  it("works on unsorted input", () => expect(percentileNearestRank([9, 1, 5, 3], 90)).toBe(9));
});

describe("summarize", () => {
  it("all-null metric: n = 0 and no stats", () => {
    expect(summarize([null, null])).toEqual({ n: 0, mean: null, median: null, p90: null, negativeCount: 0 });
  });
  it("single sample: mean = median = p90", () => {
    expect(summarize([null, 5])).toEqual({ n: 1, mean: 5, median: 5, p90: 5, negativeCount: 0 });
  });
  it("excludes nulls from every calculation and from n", () => {
    const s = summarize([null, 2, null, 4]);
    expect(s.n).toBe(2);
    expect(s.mean).toBe(3);
    expect(s.median).toBe(3);
  });
  it("includes negative values and counts them", () => {
    const s = summarize([-10, 10]);
    expect(s.negativeCount).toBe(1);
    expect(s.mean).toBe(0);
  });
  it("mean of an empty list is null", () => expect(mean([])).toBeNull());
});

describe("getTimestampOrderWarnings", () => {
  const ok: IncidentTimestamps = {
    impactStart: "2026-03-10T16:00:00.000Z",
    detectedAt: "2026-03-10T16:04:00.000Z",
    acknowledgedAt: "2026-03-10T16:10:00.000Z",
    engagedAt: "2026-03-10T16:20:00.000Z",
    mitigatedAt: "2026-03-10T16:45:00.000Z",
    resolvedAt: "2026-03-10T20:00:00.000Z",
  };
  it("no warnings for a well-ordered incident", () => expect(getTimestampOrderWarnings(ok)).toEqual([]));
  it("no warnings for an open incident (nulls skip the checks)", () => {
    expect(
      getTimestampOrderWarnings({ impactStart: ok.impactStart, detectedAt: null, acknowledgedAt: null, engagedAt: null, mitigatedAt: null, resolvedAt: null })
    ).toEqual([]);
  });
  it("warns when resolved is before mitigated", () => {
    expect(getTimestampOrderWarnings({ ...ok, resolvedAt: "2026-03-10T16:30:00.000Z" })).toEqual([
      "Resolved is before mitigated.",
    ]);
  });
  it("warns when engaged is before acknowledged", () => {
    expect(getTimestampOrderWarnings({ ...ok, engagedAt: "2026-03-10T16:05:00.000Z" })).toEqual([
      "Engaged is before acknowledged.",
    ]);
  });
  it("equal timestamps are fine", () => {
    expect(getTimestampOrderWarnings({ ...ok, detectedAt: ok.impactStart })).toEqual([]);
  });
});

describe("getOutOfOrderFields", () => {
  const ok: IncidentTimestamps = {
    impactStart: "2026-03-10T16:00:00.000Z",
    detectedAt: "2026-03-10T16:04:00.000Z",
    acknowledgedAt: "2026-03-10T16:10:00.000Z",
    engagedAt: "2026-03-10T16:20:00.000Z",
    mitigatedAt: "2026-03-10T16:45:00.000Z",
    resolvedAt: "2026-03-10T20:00:00.000Z",
  };
  it("empty for a well-ordered incident", () => expect([...getOutOfOrderFields(ok)]).toEqual([]));
  it("empty for an open incident (nulls skip the checks)", () => {
    expect([...getOutOfOrderFields({ ...ok, detectedAt: null, acknowledgedAt: null, engagedAt: null, mitigatedAt: null, resolvedAt: null })]).toEqual([]);
  });
  it("flags the later field of each failed check", () => {
    // Resolved 16:30 is before mitigated 16:45; detected 15:50 is before impact start 16:00.
    const fields = getOutOfOrderFields({ ...ok, detectedAt: "2026-03-10T15:50:00.000Z", resolvedAt: "2026-03-10T16:30:00.000Z" });
    expect([...fields].sort()).toEqual(["detectedAt", "resolvedAt"]);
  });
});

describe("formatDurationMs", () => {
  it("formats", () => {
    expect(formatDurationMs(null)).toBe("—");
    expect(formatDurationMs(30_000)).toBe("<1m");
    expect(formatDurationMs(4 * MIN)).toBe("4m");
    expect(formatDurationMs(65 * MIN)).toBe("1h 5m");
    expect(formatDurationMs(75 * HOUR)).toBe("3d 3h");
    expect(formatDurationMs(-HOUR)).toBe("-1h");
  });
});

// The five [SAMPLE] rows in lib/incidentData.ts, with the metrics worked out by hand.
// Row 3 is open (all null) and must be skipped. Row 5 is the out-of-order one.
describe("sample incidents (hand-calculated)", () => {
  const iso = (d: string, hm: string) => `${d}T${hm}:00.000Z`;
  const samples: IncidentTimestamps[] = [
    { impactStart: iso("2026-03-10", "16:00"), detectedAt: iso("2026-03-10", "16:04"), acknowledgedAt: iso("2026-03-10", "16:10"), engagedAt: iso("2026-03-10", "16:15"), mitigatedAt: iso("2026-03-10", "16:45"), resolvedAt: iso("2026-03-10", "20:00") },
    { impactStart: iso("2026-03-14", "15:00"), detectedAt: iso("2026-03-15", "15:00"), acknowledgedAt: iso("2026-03-15", "15:20"), engagedAt: iso("2026-03-15", "16:00"), mitigatedAt: iso("2026-03-15", "17:00"), resolvedAt: iso("2026-03-17", "18:00") },
    { impactStart: iso("2026-03-25", "18:30"), detectedAt: null, acknowledgedAt: null, engagedAt: null, mitigatedAt: null, resolvedAt: null },
    { impactStart: iso("2026-03-20", "22:10"), detectedAt: iso("2026-03-20", "22:12"), acknowledgedAt: iso("2026-03-20", "22:15"), engagedAt: iso("2026-03-20", "22:20"), mitigatedAt: iso("2026-03-20", "22:40"), resolvedAt: iso("2026-03-21", "17:00") },
    { impactStart: iso("2026-04-02", "14:00"), detectedAt: iso("2026-04-02", "14:10"), acknowledgedAt: iso("2026-04-02", "14:15"), engagedAt: iso("2026-04-02", "14:20"), mitigatedAt: iso("2026-04-02", "16:00"), resolvedAt: iso("2026-04-02", "15:00") },
  ];
  const r = summarizeIncidents(samples);

  it("per-incident durations for row 4", () => {
    expect(getIncidentDurations(samples[3])).toEqual({
      mttd: 2 * MIN, mtta: 3 * MIN, timeToEngage: 5 * MIN, timeToMitigate: 30 * MIN, timeToResolve: 18 * HOUR + 50 * MIN,
    });
  });
  // MTTD minutes: 4, 1440, 2, 10 -> sorted 2, 4, 10, 1440
  it("MTTD: n 4, median 7m, mean 364m, p90 1440m", () => {
    expect(r.mttd).toEqual({ n: 4, median: 7 * MIN, mean: 364 * MIN, p90: 1440 * MIN, negativeCount: 0 });
  });
  // MTTA minutes: 6, 20, 3, 5 -> sorted 3, 5, 6, 20
  it("MTTA: n 4, median 5.5m, mean 8.5m, p90 20m", () => {
    expect(r.mtta).toEqual({ n: 4, median: 5.5 * MIN, mean: 8.5 * MIN, p90: 20 * MIN, negativeCount: 0 });
  });
  // Time to engage minutes: 5, 40, 5, 5 -> sorted 5, 5, 5, 40
  it("Time to engage: n 4, median 5m, mean 13.75m, p90 40m", () => {
    expect(r.timeToEngage).toEqual({ n: 4, median: 5 * MIN, mean: 13.75 * MIN, p90: 40 * MIN, negativeCount: 0 });
  });
  // Time to mitigate minutes: 45, 1560, 30, 120 -> sorted 30, 45, 120, 1560
  it("Time to mitigate: n 4, median 82.5m, mean 438.75m, p90 1560m", () => {
    expect(r.timeToMitigate).toEqual({ n: 4, median: 82.5 * MIN, mean: 438.75 * MIN, p90: 1560 * MIN, negativeCount: 0 });
  });
  // Time to resolve minutes: 240, 4500, 1130, 60 -> sorted 60, 240, 1130, 4500
  it("Time to resolve: n 4, median 685m, mean 1482.5m, p90 4500m", () => {
    expect(r.timeToResolve).toEqual({ n: 4, median: 685 * MIN, mean: 1482.5 * MIN, p90: 4500 * MIN, negativeCount: 0 });
  });
  it("row 5 (resolved before mitigated) triggers a warning", () => {
    expect(getTimestampOrderWarnings(samples[4])).toEqual(["Resolved is before mitigated."]);
  });
});
