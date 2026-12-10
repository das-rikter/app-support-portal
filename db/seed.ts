import { config } from "dotenv";
config({ path: ".env.local" });

import { drizzle } from "drizzle-orm/postgres-js";
import { eq } from "drizzle-orm";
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

  // Pass 1: insert every row (ids are assigned by the database).
  // relatedToTitle is not a column, so it is pulled out here and used in pass 2.
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const rows = SAMPLE_INCIDENTS.map(({ relatedToTitle, ...inc }) => ({
    ...inc,
    impactStart: new Date(inc.impactStart),
    detectedAt: toDate(inc.detectedAt),
    acknowledgedAt: toDate(inc.acknowledgedAt),
    engagedAt: toDate(inc.engagedAt),
    mitigatedAt: toDate(inc.mitigatedAt),
    resolvedAt: toDate(inc.resolvedAt),
  }));
  const inserted = await db.insert(incidents).values(rows).returning({ id: incidents.id, title: incidents.title });
  console.log(`✓ Inserted ${inserted.length} sample incidents.`);

  // Pass 2: now that ids exist, link recurring samples to the earlier incident by title.
  const idByTitle = new Map(inserted.map((r) => [r.title, r.id]));
  for (const inc of SAMPLE_INCIDENTS) {
    if (!inc.relatedToTitle) continue;
    const id = idByTitle.get(inc.title);
    const relatedId = idByTitle.get(inc.relatedToTitle);
    if (id === undefined || relatedId === undefined) throw new Error(`Cannot link "${inc.title}" to "${inc.relatedToTitle}"`);
    await db.update(incidents).set({ relatedIncidentId: relatedId }).where(eq(incidents.id, id));
    console.log(`✓ Linked #${id} → #${relatedId}`);
  }

  await client.end();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
