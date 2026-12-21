import { auth } from "@/lib/auth";
import { syncStatusReports } from "@/lib/betterstackSync";
import logger from "@/lib/logger";
import { NextResponse } from "next/server";

const log = logger.child({ route: "betterstack/status-reports/sync" });

// Creates portal incidents from new Better Stack status reports and fills
// Resolved on linked open incidents. Admin only. Called by the admin Incident
// Management page (on open, every few minutes, and from its Sync button).
export async function POST() {
  const session = await auth();
  if (!session?.user) {
    log.warn("POST /api/betterstack/status-reports/sync - unauthorized");
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (session.user.role !== "Admin") {
    log.warn({ user: session.user.email }, "POST /api/betterstack/status-reports/sync - forbidden");
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const apiKey = process.env.BETTERSTACK_API_KEY;
  if (!apiKey) {
    log.error("POST /api/betterstack/status-reports/sync - BETTERSTACK_API_KEY not set");
    return NextResponse.json({ error: "BETTERSTACK_API_KEY is not configured" }, { status: 500 });
  }

  try {
    const result = await syncStatusReports(apiKey);
    if (result.created || result.resolved) {
      log.info({ ...result, user: session.user.email }, "status reports synced");
    }
    return NextResponse.json({ ...result, syncedAt: new Date().toISOString() });
  } catch (err) {
    log.error({ err }, "POST /api/betterstack/status-reports/sync - failed");
    return NextResponse.json({ error: err instanceof Error ? err.message : "Sync failed" }, { status: 502 });
  }
}
