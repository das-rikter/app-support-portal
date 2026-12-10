// Import the Excel incident log (saved as CSV) into the incidents table.
// Plan: docs/incident-schema-v2-plan.md, Step 8. Mapping logic: lib/incidentImport.ts.
//
//   npm run db:import -- <file.csv>            dry run (default): check and print, write nothing
//   npm run db:import -- <file.csv> --parity   dry run plus a per-month metrics table to compare with MTTX_Data
//   npm run db:import -- <file.csv> --commit   insert, all or nothing
//
// --commit refuses to run if any row has an error, or if an incident with the
// same title and start time is already in the database (so running it twice
// cannot duplicate rows).

import { config } from "dotenv";
config({ path: ".env.local" });

import { readFileSync } from "node:fs";
import { asc, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { incidents, rootCauseCategories } from "../db/schema";
import { importIncidentsCsv, type ImportRow } from "../lib/incidentImport";
import { formToInsert } from "../lib/incidentDb";
import { formatDurationMs, getIncidentDurations, summarize } from "../lib/incidentMetrics";
import { monthKey } from "../lib/dateRanges";
import type { IncidentForm } from "../schemas";

const args = process.argv.slice(2);
const file = args.find((a) => !a.startsWith("--"));
const commit = args.includes("--commit");
const parity = args.includes("--parity");

if (!file) {
  console.error("Usage: npm run db:import -- <file.csv> [--parity | --commit]");
  process.exit(1);
}
if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL is not set (expected in .env.local)");
  process.exit(1);
}

const pad = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + "…" : s.padEnd(n));
const fmt = (ms: number | null) => formatDurationMs(ms);
const phoenixDate = (iso: string) => new Date(iso).toLocaleString("en-US", { timeZone: "America/Phoenix", dateStyle: "short", timeStyle: "short" });

function printRows(rows: ImportRow[]) {
  console.log(`\n${pad("Line", 5)}${pad("Start (Phoenix)", 18)}${pad("Product", 24)}${pad("Title", 38)}${pad("Category", 24)}${pad("MTTD", 10)}${pad("MTTA", 10)}${pad("Mitigate", 12)}Resolve`);
  for (const r of rows) {
    if (!r.form) {
      console.log(`${pad(String(r.line), 5)}ERROR`);
    } else {
      const d = getIncidentDurations(r.form);
      console.log(
        `${pad(String(r.line), 5)}${pad(phoenixDate(r.form.impactStart), 18)}${pad(r.form.product, 24)}${pad(r.form.title, 38)}` +
        `${pad(r.form.rootCauseCategory, 24)}${pad(fmt(d.mttd), 10)}${pad(fmt(d.mtta), 10)}${pad(fmt(d.timeToMitigate), 12)}${fmt(d.timeToResolve)}`,
      );
    }
    for (const e of r.errors) console.log(`       ✗ ${e}`);
    for (const w of r.warnings) console.log(`       ! ${w}`);
  }
}

// Per Phoenix month: count, then mean and median of each metric (the MTTX_Data layout).
function printParity(forms: IncidentForm[]) {
  const byMonth = new Map<string, IncidentForm[]>();
  for (const f of forms) {
    const key = monthKey(f.impactStart);
    byMonth.set(key, [...(byMonth.get(key) ?? []), f]);
  }
  const metrics = [["MTTD", "mttd"], ["MTTA", "mtta"], ["Mitigate", "timeToMitigate"], ["Resolve", "timeToResolve"]] as const;
  console.log("\nParity (Phoenix months, mean / median):");
  console.log(pad("Month", 9) + pad("Count", 7) + metrics.map(([label]) => pad(label, 24)).join(""));
  for (const [month, list] of [...byMonth].sort(([a], [b]) => a.localeCompare(b))) {
    const durations = list.map(getIncidentDurations);
    const cells = metrics.map(([, key]) => {
      const s = summarize(durations.map((d) => d[key]));
      return pad(`${fmt(s.mean)} / ${fmt(s.median)}`, 24);
    });
    console.log(pad(month, 9) + pad(String(list.length), 7) + cells.join(""));
  }
}

async function main() {
  const client = postgres(process.env.DATABASE_URL!, { max: 1 });
  const db = drizzle(client);
  try {
    const categories = await db.select().from(rootCauseCategories).orderBy(asc(rootCauseCategories.sortOrder));
    const result = importIncidentsCsv(readFileSync(file!, "utf8"), categories);

    if (result.fileErrors.length > 0) {
      for (const e of result.fileErrors) console.error(`✗ ${e}`);
      process.exitCode = 1;
      return;
    }

    printRows(result.rows);

    console.log("\nRoot cause -> category (edit CAUSE_CATEGORIES in lib/incidentImport.ts, or add a root_cause_category column):");
    for (const c of result.causeSummary) {
      console.log(`  ${pad(c.cause || "(blank)", 24)}${pad(c.category, 24)}${c.count}${c.mapped ? "" : "   <- not in the list, defaulted"}`);
    }

    const good = result.rows.filter((r) => r.form);
    const errorRows = result.rows.filter((r) => r.errors.length > 0);
    const warningCount = result.rows.reduce((n, r) => n + r.warnings.length, 0);

    if (parity) printParity(good.map((r) => r.form!));

    console.log(`\n${result.rows.length} rows: ${good.length} ok, ${errorRows.length} with errors, ${warningCount} warnings.`);

    if (!commit) {
      console.log("Dry run: nothing was written. Fix any errors, then run again with --commit.");
      if (errorRows.length > 0) process.exitCode = 1;
      return;
    }

    if (errorRows.length > 0) {
      console.error(`✗ Not importing: lines ${errorRows.map((r) => r.line).join(", ")} have errors.`);
      process.exitCode = 1;
      return;
    }

    // Refuse to import anything that is already there.
    const existing = await db.select({ title: incidents.title, impactStart: incidents.impactStart }).from(incidents);
    const existingKeys = new Set(existing.map((e) => `${e.title}|${e.impactStart.toISOString()}`));
    const duplicates = good.filter((r) => existingKeys.has(`${r.form!.title}|${r.form!.impactStart}`));
    if (duplicates.length > 0) {
      console.error(`✗ Not importing: lines ${duplicates.map((r) => r.line).join(", ")} are already in the database (same title and start).`);
      process.exitCode = 1;
      return;
    }

    // One transaction, two passes: insert every row, then link recurring rows to the earlier incident.
    await db.transaction(async (tx) => {
      const idByLine = new Map<number, number>();
      for (const r of good) {
        const [row] = await tx.insert(incidents).values(formToInsert(r.form!)).returning({ id: incidents.id });
        idByLine.set(r.line, row.id);
      }
      for (const r of good) {
        if (r.relatedLine === null) continue;
        await tx.update(incidents).set({ relatedIncidentId: idByLine.get(r.relatedLine)! }).where(eq(incidents.id, idByLine.get(r.line)!));
      }
    });
    console.log(`✓ Imported ${good.length} incidents.`);
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
