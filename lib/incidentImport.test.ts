import { beforeAll, describe, expect, it } from "vitest";
import { importIncidentsCsv, parseCsv, parseExcelDateTime } from "./incidentImport";
import type { RootCauseCategoryOption } from "./rootCauseCategories";

// Not Phoenix on purpose: proves the import uses America/Phoenix, not the machine's zone.
beforeAll(() => {
  process.env.TZ = "Europe/London";
});

const CATEGORIES: RootCauseCategoryOption[] = [
  "change", "credentials_expiration", "infrastructure", "capacity", "data", "vendor", "unknown",
].map((value, i) => ({ value, label: value, description: "", sortOrder: i * 10, active: true }));

const HEADER =
  "Incident Severity Level,Product,Incident Title,Month,Incident Start,Initial Detection (Alert) Notification (MST)," +
  "Acknowledgement of Alert (MST),Incident Response Initiated (MST),Mitigation Time,Incident Closure," +
  "Internal or External Users Impacted,Internal Alert,Notification Method,Root Cause,Recurring Issue,Internally Caused";

// Rows shaped like the Excel log (titles made up; the real log stays out of Git).
const AUTH = "P4,Social Media and Reputation Management,[TEST] Sample incident A,Jan,1/7/2026 7:15,1/7/2026 7:26,1/7/2026 7:35,1/7/2026 7:36,1/7/2026 8:13,1/7/2026 8:13,0,1,Datadog,Secret Key,1,1";
const CRAIGSLIST = "P1,LotVantage,[TEST] Sample incident B,Jan,1/9/2026 10:52,1/9/2026 10:52,1/9/2026 11:00,1/9/2026 11:02,1/9/2026 11:20,1/9/2026 11:20,2,1,Internal Alerts,Partner,0,0";
const LOGIN = 'P1,Consumer Data & Experience Platform,[TEST] Sample incident C,Jan,1/29/2026 11:45,1/29/2026 11:49,1/29/2026 11:52,1/29/2026 11:57,1/29/2026 11:59,1/29/2026 11:59,3,1,Datadog,Server,1,1';
const CRAWLERS = "P3,Awareness Solutions,[TEST] Sample incident D,November,11/16/2026 21:00,11/17/2026 7:23,11/17/2026 7:23,11/17/2026,11/17/2026 8:21,11/17/2026 8:42,2,0,Internal Team Member,Background Worker,0,1";
const NAV = "P3,Consumer Data & Experience Platform,[TEST] Sample incident E,August,8/29/2026 15:36,8/30/2026 7:41,8/30/2026 7:20,8/30/2026 7:49,8/30/2026 8:01,8/31/2026 12:15,3,1,Datadog,Server,1,0";
const MULTI = '"P4","CDXP, SMRM, Power Text",[TEST] Sample incident F,November,11/9/2026 13:16,11/9/2026 13:16,11/9/2026 13:16,11/9/2026 13:16,11/9/2026 13:51,11/9/2026 16:08,3,0,Internal Team Member,3rd Party,0,0';

function run(...rows: string[]) {
  return importIncidentsCsv([HEADER, ...rows].join("\r\n"), CATEGORIES);
}

describe("parseCsv", () => {
  it("handles quotes, escaped quotes, commas and CRLF", () => {
    expect(parseCsv('a,"b, c","say ""hi"""\r\n1,2,3\r\n')).toEqual([["a", "b, c", 'say "hi"'], ["1", "2", "3"]]);
  });
});

describe("parseExcelDateTime", () => {
  it("reads Phoenix wall-clock time (UTC-7, no DST)", () => {
    expect(parseExcelDateTime("1/7/2026 7:15")).toBe("2026-01-07T14:15:00.000Z");
    expect(parseExcelDateTime("7/18/2026 4:00")).toBe("2026-07-18T11:00:00.000Z"); // summer: still -7
    expect(parseExcelDateTime("1/7/2026 7:15 PM")).toBe("2026-01-08T02:15:00.000Z");
    expect(parseExcelDateTime("1/7/2026 12:05 AM")).toBe("2026-01-07T07:05:00.000Z");
  });
  it("blank is null; a date without a time or an impossible date is an error", () => {
    expect(parseExcelDateTime("  ")).toBeNull();
    expect(() => parseExcelDateTime("11/17/2026")).toThrow(/no time/);
    expect(() => parseExcelDateTime("2/30/2026 1:00")).toThrow(/not a real date/);
  });
});

describe("importIncidentsCsv", () => {
  it("maps a row: product alias, audience/impact from Users Impacted, detection method, category", () => {
    const { rows, fileErrors } = run(AUTH, CRAIGSLIST, LOGIN);
    expect(fileErrors).toEqual([]);
    const [auth, craig, login] = rows.map((r) => r.form!);

    expect(auth.product).toBe("SMRM");
    expect(auth.impactLevel).toBe("none");
    expect(auth.audience).toBe("external");
    expect(auth.detectionMethod).toBe("datadog");
    expect(auth.rootCauseCategory).toBe("credentials_expiration");
    expect(auth.recurring).toBe(true);
    expect(auth.dasCaused).toBe(true);
    expect(auth.impactStartSource).toBe("manual");

    expect(craig.audience).toBe("external");
    expect(craig.impactLevel).toBe("degraded");
    expect(craig.detectionMethod).toBe("internal_tooling");
    expect(craig.rootCauseCategory).toBe("vendor");

    expect(login.product).toBe("CDXP");
    expect(login.audience).toBe("both");
  });

  it("keeps a comma-separated multi-product row as written", () => {
    expect(run(MULTI).rows[0].form!.product).toBe("CDXP, SMRM, Power Text");
  });

  it("a date without a time is an error and the row is not imported", () => {
    const [row] = run(CRAWLERS).rows;
    expect(row.form).toBeNull();
    expect(row.errors.join()).toMatch(/no time/);
  });

  it("out-of-order times are warnings, not errors", () => {
    const [row] = run(NAV).rows;
    expect(row.errors).toEqual([]);
    expect(row.warnings).toContain("Acknowledged is before detected.");
  });

  it("warns when Internal Alert disagrees with the notification method", () => {
    const [row] = run(NAV.replace(",1,Datadog,", ",0,Datadog,")).rows;
    expect(row.warnings.join()).toMatch(/Internal Alert is 0/);
  });

  it("an unmapped cause becomes unknown and is listed in the cause summary", () => {
    const result = run(CRAIGSLIST.replace(",Partner,", ",Gremlins,"));
    expect(result.rows[0].form!.rootCauseCategory).toBe("unknown");
    expect(result.causeSummary).toEqual([{ cause: "Gremlins", category: "unknown", count: 1, mapped: false }]);
  });

  it("optional columns override the defaults; related_row links to an earlier row", () => {
    const csv = [
      HEADER + ",root_cause_category,impact_level,related_row",
      AUTH + ",,,",
      CRAIGSLIST.replace(",0,0", ",1,0") + ",Data,outage,2", // recurring, related to line 2
    ].join("\n");
    const [, second] = importIncidentsCsv(csv, CATEGORIES).rows;
    expect(second.errors).toEqual([]);
    expect(second.form!.rootCauseCategory).toBe("data");
    expect(second.form!.impactLevel).toBe("outage");
    expect(second.relatedLine).toBe(2);
  });

  it("related_row on a non-recurring row, or pointing at a later row, is an error", () => {
    const notRecurring = importIncidentsCsv([HEADER + ",related_row", AUTH + ",", CRAIGSLIST + ",2"].join("\n"), CATEGORIES);
    expect(notRecurring.rows[1].errors.join()).toMatch(/Recurring Issue is 0/);

    // AUTH is recurring and points at line 2, which started later (1/9 vs 1/7).
    const later = importIncidentsCsv([HEADER + ",related_row", CRAIGSLIST + ",", AUTH + ",2"].join("\n"), CATEGORIES);
    expect(later.rows[1].errors.join()).toMatch(/did not start before/);
  });

  it("reports missing columns instead of guessing", () => {
    const result = importIncidentsCsv("Product,Incident Title\nX,Y", CATEGORIES);
    expect(result.rows).toEqual([]);
    expect(result.fileErrors[0]).toMatch(/Missing columns: severity/);
  });
});
