import { db } from "@/db";
import { incidents } from "@/db/schema";
import { auth } from "@/lib/auth";
import logger from "@/lib/logger";
import { count, desc, ne } from "drizzle-orm";
import { NextResponse } from "next/server";

const log = logger.child({ route: "incidents/causes" });

// Distinct non-empty `cause` values with how often each is used, most used
// first. The form suggests these so the same cause is not typed five different ways.
export async function GET() {
  const session = await auth();
  if (!session?.user) {
    log.warn("GET /api/incidents/causes - unauthorized");
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const rows = await db
    .select({ cause: incidents.cause, count: count() })
    .from(incidents)
    .where(ne(incidents.cause, ""))
    .groupBy(incidents.cause)
    .orderBy(desc(count()), incidents.cause);

  return NextResponse.json(rows);
}
