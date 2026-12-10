// Turns the Excel incident log (exported as CSV) into incident form values.
// Pure functions, no database: scripts/import-incidents.ts does the reading,
// printing and inserting. Plan: docs/incident-schema-v2-plan.md, Step 8.
//
// Excel times are Phoenix wall-clock times ("MST" in the sheet's headers).

import { IncidentFormSchema, type IncidentForm } from "@/schemas";
import { isAlerted, type DetectionMethod } from "@/lib/incidentClassification";
import { getTimestampOrderWarnings } from "@/lib/incidentMetrics";
import { zonedParts, zonedTimeToInstant } from "@/lib/reportingTimezone";
import type { RootCauseCategoryOption } from "@/lib/rootCauseCategories";

// ---------------------------------------------------------------------------
// Lookup tables. Edit these, then re-run the dry run.
// ---------------------------------------------------------------------------

/** Product names in the sheet -> the short name used in the portal. */
export const PRODUCT_ALIASES: Record<string, string> = {
  "consumer data & experience platform": "CDXP",
  "consumer data and experience platform": "CDXP",
  "social media and reputation management": "SMRM",
  "social media & reputation management": "SMRM",
};

/** Excel "Notification Method" -> detection method. */
export const NOTIFICATION_METHODS: Record<string, DetectionMethod> = {
  "datadog": "datadog",
  "better stack": "betterstack",
  "betterstack": "betterstack",
  "internal alerts": "internal_tooling",
  "internal alert": "internal_tooling",
  "internal tooling": "internal_tooling",
  "internal team member": "internal_team_member",
  "client report": "client_report",
  "partner report": "partner_report",
};

/**
 * Excel "Root Cause" (free text) -> suggested root-cause category. A
 * root_cause_category column in the CSV overrides this for a single row.
 * Causes not listed here import as "unknown" with a warning.
 */
export const CAUSE_CATEGORIES: Record<string, string> = {
  "secret key": "credentials_expiration",
  "license expiration": "credentials_expiration",
  "code deployment": "change",
  "code change": "change",
  "server": "infrastructure",
  "restart": "infrastructure",
  "background worker": "infrastructure",
  "network": "infrastructure",
  "dns": "infrastructure",
  "cloud infrastructure": "infrastructure",
  "cloud services": "infrastructure",
  "logging": "capacity",
  "database": "data",
  "database query": "data",
  "connector": "data",
  "partner": "vendor",
  "3rd party": "vendor",
  "mailgun": "vendor",
};

// ---------------------------------------------------------------------------
// CSV
// ---------------------------------------------------------------------------

/** Minimal RFC 4180 CSV parser: quoted fields, "" escapes, commas and newlines inside quotes. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  const src = text.replace(/^\uFEFF/, ""); // Excel adds an invisible byte-order mark (U+FEFF) at the start

  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") { row.push(field); field = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && src[i + 1] === "\n") i++;
      row.push(field); rows.push(row); row = []; field = "";
    } else field += c;
  }
  if (field !== "" || row.length > 0) { row.push(field); rows.push(row); }
  return rows;
}

// Header text -> comparable key: "Initial Detection (Alert) Notification (MST)" -> "initialdetectionalertnotificationmst".
function headerKey(h: string): string {
  return h.toLowerCase().replace(/[^a-z0-9]/g, "");
}

// Each field and the header names it may appear under (as header keys).
const COLUMNS = {
  severity: ["incidentseveritylevel", "severity"],
  product: ["product"],
  title: ["incidenttitle", "title"],
  impactStart: ["incidentstart", "combinedincidentstartdatetime"],
  detectedAt: ["initialdetectionalertnotificationmst", "initialdetectionalertnotification"],
  acknowledgedAt: ["acknowledgementofalertmst", "acknowledgementofalert"],
  engagedAt: ["incidentresponseinitiatedmst", "incidentresponseinitiated"],
  mitigatedAt: ["mitigationtime", "combinedmitigationdatetime"],
  resolvedAt: ["incidentclosure", "combinedincidentclosuredatetime"],
  usersImpacted: ["internalorexternalusersimpacted"],
  internalAlert: ["internalalert"],
  notificationMethod: ["notificationmethod"],
  cause: ["rootcause"],
  recurring: ["recurringissue"],
  dasCaused: ["internallycaused"],
  // Optional columns: blank or missing means "use the default".
  function: ["function"],
  audience: ["audience"],
  impactLevel: ["impactlevel"],
  rootCauseCategory: ["rootcausecategory"],
  vendor: ["vendor"],
  detectionMethod: ["detectionmethod"],
  relatedRow: ["relatedrow"],
} as const;

type Column = keyof typeof COLUMNS;
const OPTIONAL: Column[] = ["function", "audience", "impactLevel", "rootCauseCategory", "vendor", "detectionMethod", "relatedRow"];

// ---------------------------------------------------------------------------
// Cell parsers. Each throws an Error with a readable message.
// ---------------------------------------------------------------------------

/**
 * "1/7/2026 7:15", "1/7/2026 7:15:00" or "1/7/2026 7:15 PM" (Phoenix time)
 * -> ISO UTC string. Blank -> null. A date with no time is an error.
 */
export function parseExcelDateTime(value: string): string | null {
  const v = value.trim();
  if (v === "") return null;
  const m = v.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})\s+(\d{1,2}):(\d{2})(?::\d{2})?\s*([AaPp][Mm])?$/);
  if (!m) {
    if (/^\d{1,2}\/\d{1,2}\/\d{4}$/.test(v)) throw new Error(`"${v}" has a date but no time`);
    throw new Error(`"${v}" is not a date and time like 1/7/2026 7:15`);
  }
  const [, mo, d, y, h, min, ampm] = m;
  let hour = Number(h);
  if (ampm) {
    if (hour < 1 || hour > 12) throw new Error(`"${v}" has an hour outside 1-12`);
    hour = (hour % 12) + (ampm.toLowerCase() === "pm" ? 12 : 0);
  }
  const month = Number(mo), day = Number(d), year = Number(y), minute = Number(min);
  if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59) throw new Error(`"${v}" is not a real date and time`);
  const instant = zonedTimeToInstant(year, month, day, hour, minute);
  // A day that does not exist (2/30) rolls into the next month: reject it.
  if (zonedParts(instant).day !== day) throw new Error(`"${v}" is not a real date`);
  return instant.toISOString();
}

function parseFlag(value: string, column: string): boolean {
  const v = value.trim();
  if (v === "1") return true;
  if (v === "0" || v === "") return false;
  throw new Error(`${column} must be 0 or 1, got "${v}"`);
}

/** Excel "Internal or External Users Impacted": 0 nobody, 1 internal, 2 external, 3 both. */
function parseUsersImpacted(value: string): 0 | 1 | 2 | 3 {
  const v = value.trim();
  if (v === "0" || v === "1" || v === "2" || v === "3") return Number(v) as 0 | 1 | 2 | 3;
  throw new Error(`Users Impacted must be 0, 1, 2 or 3, got "${v}"`);
}

// ---------------------------------------------------------------------------
// Rows
// ---------------------------------------------------------------------------

export interface ImportRow {
  line: number;                 // line in the CSV file (the header is line 1)
  form: IncidentForm | null;    // null when the row has errors
  relatedLine: number | null;   // related_row, linked after insert
  errors: string[];             // block the import
  warnings: string[];           // shown, do not block
}

export interface ImportResult {
  rows: ImportRow[];
  fileErrors: string[];         // e.g. missing columns
  /** Each distinct cause and the category it got, for review. */
  causeSummary: { cause: string; category: string; count: number; mapped: boolean }[];
}

/** Parse and validate a whole CSV. `categories` comes from the root_cause_categories table. */
export function importIncidentsCsv(text: string, categories: RootCauseCategoryOption[]): ImportResult {
  const table = parseCsv(text);
  const header = (table[0] ?? []).map(headerKey);

  // Find each column's index.
  const index = {} as Record<Column, number>;
  const missing: string[] = [];
  for (const [col, names] of Object.entries(COLUMNS) as [Column, readonly string[]][]) {
    index[col] = header.findIndex((h) => names.includes(h));
    if (index[col] === -1 && !OPTIONAL.includes(col)) missing.push(col);
  }
  if (missing.length > 0) {
    return { rows: [], fileErrors: [`Missing columns: ${missing.join(", ")}. Found: ${table[0]?.join(" | ") ?? "(empty file)"}`], causeSummary: [] };
  }

  const rows: ImportRow[] = [];
  for (let i = 1; i < table.length; i++) {
    const cells = table[i];
    if (cells.every((c) => c.trim() === "")) continue; // blank line
    const cell = (col: Column) => (index[col] === -1 ? "" : (cells[index[col]] ?? "").trim());
    rows.push(mapRow(cell, i + 1, categories));
  }

  // Related rows must point at another imported row that started earlier.
  const byLine = new Map(rows.map((r) => [r.line, r]));
  for (const r of rows) {
    if (r.relatedLine === null) continue;
    const target = byLine.get(r.relatedLine);
    if (!target) r.errors.push(`related_row ${r.relatedLine} is not a data row in this file`);
    else if (r.relatedLine === r.line) r.errors.push("related_row points at itself");
    else if (r.form && target.form && target.form.impactStart >= r.form.impactStart) {
      r.errors.push(`related_row ${r.relatedLine} did not start before this incident`);
    }
  }

  return { rows, fileErrors: [], causeSummary: summarizeCauses(rows) };
}

function mapRow(cell: (col: Column) => string, line: number, categories: RootCauseCategoryOption[]): ImportRow {
  const errors: string[] = [];
  const warnings: string[] = [];
  // Run a parser; on failure record the message and carry on, so every problem in the row is listed at once.
  function attempt<T>(fn: () => T, fallback: T): T {
    try { return fn(); } catch (e) { errors.push(e instanceof Error ? e.message : String(e)); return fallback; }
  }

  const time = (col: Column) => attempt(() => parseExcelDateTime(cell(col)), null);
  const impactStart = time("impactStart");
  if (cell("impactStart") === "") errors.push("Incident Start is blank");

  // Product: trim, collapse spaces, apply aliases (CDXP, SMRM).
  const rawProduct = cell("product").replace(/\s+/g, " ");
  const product = PRODUCT_ALIASES[rawProduct.toLowerCase()] ?? rawProduct;

  // Who was affected.
  const users = attempt(() => parseUsersImpacted(cell("usersImpacted")), null);
  let audience = cell("audience").toLowerCase();
  let impactLevel = cell("impactLevel").toLowerCase();
  if (users !== null) {
    if (!audience) {
      audience = users === 1 ? "internal" : users === 3 ? "both" : "external";
      if (users === 0) warnings.push("Nobody impacted (0): audience set to External; change it if the service is internal");
    }
    if (!impactLevel) impactLevel = users === 0 ? "none" : "degraded";
  }

  // How it was detected.
  const method = cell("detectionMethod").toLowerCase() || cell("notificationMethod").toLowerCase();
  const detectionMethod = NOTIFICATION_METHODS[method] ?? (method.replace(/\s+/g, "_") as DetectionMethod);
  const excelAlert = attempt(() => parseFlag(cell("internalAlert"), "Internal Alert"), false);
  if (NOTIFICATION_METHODS[method] && isAlerted(detectionMethod) !== excelAlert) {
    warnings.push(`Internal Alert is ${excelAlert ? 1 : 0} but "${cell("notificationMethod")}" counts as ${isAlerted(detectionMethod) ? "alerted" : "not alerted"}`);
  }

  // Root cause and category.
  const cause = cell("cause");
  const override = cell("rootCauseCategory").toLowerCase();
  let rootCauseCategory: string;
  if (override) {
    const match = categories.find((c) => c.value === override || c.label.toLowerCase() === override);
    if (!match) errors.push(`root_cause_category "${cell("rootCauseCategory")}" is not a category`);
    rootCauseCategory = match?.value ?? override;
  } else {
    rootCauseCategory = CAUSE_CATEGORIES[cause.toLowerCase()] ?? "unknown";
    if (!categories.some((c) => c.value === rootCauseCategory)) errors.push(`Category "${rootCauseCategory}" is not in the categories table`);
  }

  const recurring = attempt(() => parseFlag(cell("recurring"), "Recurring Issue"), false);
  const relatedText = cell("relatedRow");
  const relatedLine = relatedText === "" ? null : Number(relatedText);
  if (relatedLine !== null && !Number.isInteger(relatedLine)) errors.push(`related_row "${relatedText}" is not a row number`);
  if (relatedLine !== null && !recurring) errors.push("related_row is set but Recurring Issue is 0");
  if (recurring && relatedLine === null) warnings.push("Recurring with no related_row (allowed)");

  const candidate = {
    product,
    function: cell("function"),
    severity: cell("severity").toUpperCase(),
    title: cell("title"),
    impactStart,
    detectedAt: time("detectedAt"),
    acknowledgedAt: time("acknowledgedAt"),
    engagedAt: time("engagedAt"),
    mitigatedAt: time("mitigatedAt"),
    resolvedAt: time("resolvedAt"),
    audience,
    impactLevel,
    detectionMethod,
    cause,
    rootCauseCategory,
    vendor: cell("vendor"),
    dasCaused: attempt(() => parseFlag(cell("dasCaused"), "Internally Caused"), false),
    recurring,
    // All timestamp sources default to "manual"; relatedIncidentId is set after insert.
  };

  const parsed = IncidentFormSchema.safeParse(candidate);
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      // impactStart already has a clearer message above.
      if (issue.path[0] === "impactStart" && impactStart === null) continue;
      errors.push(`${issue.path.join(".")}: ${issue.message}`);
    }
  }
  if (parsed.success) warnings.push(...getTimestampOrderWarnings(parsed.data));

  return { line, form: parsed.success && errors.length === 0 ? parsed.data : null, relatedLine, errors, warnings };
}

function summarizeCauses(rows: ImportRow[]): ImportResult["causeSummary"] {
  const counts = new Map<string, { cause: string; category: string; count: number; mapped: boolean }>();
  for (const r of rows) {
    if (!r.form) continue;
    const key = `${r.form.cause.toLowerCase()}|${r.form.rootCauseCategory}`;
    const entry = counts.get(key) ?? { cause: r.form.cause, category: r.form.rootCauseCategory, count: 0, mapped: r.form.cause.toLowerCase() in CAUSE_CATEGORIES };
    entry.count++;
    counts.set(key, entry);
  }
  return [...counts.values()].sort((a, b) => a.category.localeCompare(b.category) || a.cause.localeCompare(b.cause));
}
