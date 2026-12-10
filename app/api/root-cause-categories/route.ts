import { auth } from "@/lib/auth";
import logger from "@/lib/logger";
import { createRootCauseCategory, listRootCauseCategories } from "@/lib/rootCauseCategoryDb";
import { NewRootCauseCategorySchema } from "@/schemas";
import { NextRequest, NextResponse } from "next/server";

const log = logger.child({ route: "root-cause-categories" });

// Every category (active and inactive), in display order. Inactive ones are
// still needed to label old incidents; the form hides them.
export async function GET() {
  const session = await auth();
  if (!session?.user) {
    log.warn("GET /api/root-cause-categories - unauthorized");
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  return NextResponse.json(await listRootCauseCategories());
}

// Admin only: add a category ({ label, description }).
export async function POST(request: NextRequest) {
  const session = await auth();
  if (!session?.user) {
    log.warn("POST /api/root-cause-categories - unauthorized");
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (session.user.role !== "Admin") {
    log.warn({ user: session.user.email }, "POST /api/root-cause-categories - forbidden");
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = NewRootCauseCategorySchema.safeParse(body);
  if (!parsed.success) {
    log.warn({ errors: parsed.error.flatten() }, "POST /api/root-cause-categories - validation failed");
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid category" }, { status: 400 });
  }

  const result = await createRootCauseCategory(parsed.data.label, parsed.data.description);
  if (!result.ok) {
    log.warn({ label: parsed.data.label, error: result.error }, "POST /api/root-cause-categories - refused");
    return NextResponse.json({ error: result.error }, { status: result.status });
  }

  log.info({ value: result.category.value, user: session.user.email }, "root-cause category created");
  return NextResponse.json(result.category, { status: 201 });
}
