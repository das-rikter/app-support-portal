import { db } from "@/db";
import { incidents } from "@/db/schema";
import { auth } from "@/lib/auth";
import { rowToIncident } from "@/lib/incidentDb";
import logger from "@/lib/logger";
import { and, eq, isNull, sql } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";

const log = logger.child({ route: "incidents/[id]/acknowledge" });

// Stamps acknowledgedAt = now() the first time it is called for an incident.
// Idempotent: if acknowledgedAt is already set, the incident is returned
// unchanged and the original time is never overwritten.
export async function POST(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth();
  if (!session?.user) {
    log.warn("POST /api/incidents/[id]/acknowledge - unauthorized");
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (session.user.role !== "Admin") {
    log.warn({ user: session.user.email }, "POST /api/incidents/[id]/acknowledge - forbidden");
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { id } = await params;
  const idNum = Number(id);
  if (!Number.isInteger(idNum) || idNum < 1) {
    log.warn({ id }, "POST /api/incidents/[id]/acknowledge - invalid id");
    return NextResponse.json({ error: "Invalid id" }, { status: 400 });
  }

  // One conditional UPDATE (not read-then-write) so two clicks close together
  // cannot both write: the WHERE clause only matches while acknowledged_at is
  // still NULL, so the second click matches no row.
  const [updated] = await db
    .update(incidents)
    .set({
      acknowledgedAt: sql`now()`,
      acknowledgedSource: "manual",
      updatedAt: sql`now()`,
    })
    .where(and(eq(incidents.id, idNum), isNull(incidents.acknowledgedAt)))
    .returning();

  if (updated) {
    log.info({ id: idNum, user: session.user.email }, "incident acknowledged");
    return NextResponse.json(rowToIncident(updated));
  }

  // No row updated: either already acknowledged (return it unchanged) or no such incident.
  const [existing] = await db.select().from(incidents).where(eq(incidents.id, idNum)).limit(1);
  if (!existing) {
    log.warn({ id: idNum }, "POST /api/incidents/[id]/acknowledge - not found");
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  return NextResponse.json(rowToIncident(existing));
}
