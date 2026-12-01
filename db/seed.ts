import { config } from "dotenv";
config({ path: ".env.local" });

import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { incidents } from "./schema";
import { SAMPLE_INCIDENTS } from "../lib/incidentData";

// ISO string -> Date, or null. The timestamptz columns take JS Dates.
function toDate(iso: string | null): Date | null {
  return iso ? new Date(iso) : null;
}

async function main() {
  const client = postgres(process.env.DATABASE_URL!, { max: 1 });
  const db = drizzle(client);

  console.log("Seeding sample incidents…");

  const rows = SAMPLE_INCIDENTS.map((inc) => ({
    ...inc,
    impactStart: new Date(inc.impactStart),
    detectedAt: toDate(inc.detectedAt),
    acknowledgedAt: toDate(inc.acknowledgedAt),
    mitigatedAt: toDate(inc.mitigatedAt),
    resolvedAt: toDate(inc.resolvedAt),
  }));

  await db.insert(incidents).values(rows);
  console.log(`✓ Inserted ${rows.length} sample incidents.`);

  await client.end();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
