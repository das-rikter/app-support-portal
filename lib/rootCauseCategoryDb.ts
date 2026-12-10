// Server-only database helpers for root-cause categories (plan section 9.4).
import { db } from "@/db";
import { rootCauseCategories, type RootCauseCategoryRow } from "@/db/schema";
import { categoryValueFromLabel, type RootCauseCategoryOption } from "@/lib/rootCauseCategories";
import { asc, eq, max } from "drizzle-orm";

function toOption(row: RootCauseCategoryRow): RootCauseCategoryOption {
  return { value: row.value, label: row.label, description: row.description, sortOrder: row.sortOrder, active: row.active };
}

/** Every category, active or not, in display order. */
export async function listRootCauseCategories(): Promise<RootCauseCategoryOption[]> {
  const rows = await db.select().from(rootCauseCategories).orderBy(asc(rootCauseCategories.sortOrder), asc(rootCauseCategories.label));
  return rows.map(toOption);
}

/**
 * For incident create/update: an error message when `value` is not a known
 * category, or null when it is. Inactive categories are still accepted, so an
 * old incident filed under one can be saved again unchanged.
 */
export async function validateRootCauseCategory(value: string): Promise<string | null> {
  const [row] = await db
    .select({ value: rootCauseCategories.value })
    .from(rootCauseCategories)
    .where(eq(rootCauseCategories.value, value))
    .limit(1);
  return row ? null : `Unknown root-cause category "${value}"`;
}

export type CreateCategoryResult =
  | { ok: true; category: RootCauseCategoryOption }
  | { ok: false; status: 400 | 409; error: string };

/**
 * Adds a category at the end of the list. Its value is made from the label
 * ("Network / DNS" -> "network_dns"). Refused when the label has no letters or
 * digits, or when the value or the label (any letter case) is already taken.
 */
export async function createRootCauseCategory(label: string, description: string): Promise<CreateCategoryResult> {
  const value = categoryValueFromLabel(label);
  if (!value) return { ok: false, status: 400, error: "The name needs at least one letter or digit" };

  const existing = await listRootCauseCategories();
  const clash = existing.find((c) => c.value === value || c.label.toLowerCase() === label.toLowerCase());
  if (clash) {
    const hidden = clash.active ? "" : " (it is inactive: turn it back on in Drizzle Studio)";
    return { ok: false, status: 409, error: `A category like that already exists: "${clash.label}"${hidden}` };
  }

  const [{ highest }] = await db.select({ highest: max(rootCauseCategories.sortOrder) }).from(rootCauseCategories);
  const [row] = await db
    .insert(rootCauseCategories)
    .values({ value, label, description, sortOrder: (highest ?? 0) + 10 })
    .onConflictDoNothing() // two saves at the same moment: the second one finds nothing to insert
    .returning();
  if (!row) return { ok: false, status: 409, error: `A category like that already exists` };
  return { ok: true, category: toOption(row) };
}
