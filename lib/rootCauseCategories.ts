// Root-cause categories. The list itself lives in the database
// (root_cause_categories table, plan section 9.4) so Admins can add one without
// a code change; the migration inserted the original 7. This file only holds
// shared helpers: no database code, so the browser can use it too.
//
// Classification rule: the category is the cause the team could ACT on. If a
// vendor event led the team to change settings and that change later caused
// the incident, the category is "change" and the `vendor` field records the vendor.

/** A category's stored value (a slug such as "credentials_expiration"). */
export type RootCauseCategory = string;

/** One row of the root_cause_categories table, as the API returns it. */
export interface RootCauseCategoryOption {
  value: string;
  label: string;
  description: string;
  sortOrder: number;
  active: boolean; // inactive = hidden from the form, kept on old incidents
}

/** The default for new incidents. It must always exist and stay active. */
export const DEFAULT_ROOT_CAUSE_CATEGORY = "unknown";

/** The label for a stored value, or the value itself if the list doesn't have it (yet). */
export function rootCauseLabel(value: string, categories: RootCauseCategoryOption[]): string {
  return categories.find((c) => c.value === value)?.label ?? value;
}

/**
 * The stored value for a new category, made from its label:
 * "Network / DNS" -> "network_dns". Lowercase letters and digits only,
 * joined by single underscores. Empty when the label has no letters or digits.
 */
export function categoryValueFromLabel(label: string): string {
  return label
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}
