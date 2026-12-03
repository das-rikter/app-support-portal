// Server-only helper for the incident create/update routes (not a route itself:
// Next.js only treats files named route.ts as routes).
import { db } from "@/db";
import { incidents } from "@/db/schema";
import { eq } from "drizzle-orm";

// Checks a relatedIncidentId against the database. Zod already ensured that a
// link is only set when `recurring` is true; these rules need the data:
//   - it is not the incident's own id
//   - the linked incident exists
//   - the linked incident started earlier (recurring means "happened before")
// Returns an error message, or null when the link is fine (or not set).
export async function validateRelatedIncident(
  relatedIncidentId: number | null,
  impactStartIso: string,
  selfId?: number
): Promise<string | null> {
  if (relatedIncidentId === null) return null;
  if (selfId !== undefined && relatedIncidentId === selfId) {
    return "An incident cannot be related to itself";
  }
  const [related] = await db
    .select({ impactStart: incidents.impactStart })
    .from(incidents)
    .where(eq(incidents.id, relatedIncidentId))
    .limit(1);
  if (!related) return "Related incident not found";
  if (related.impactStart.getTime() >= new Date(impactStartIso).getTime()) {
    return "Related incident must have started before this one";
  }
  return null;
}
