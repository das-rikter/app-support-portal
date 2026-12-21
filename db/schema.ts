import { boolean, index, integer, pgTable, serial, text, timestamp, type AnyPgColumn } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

export const incidents = pgTable("incidents", {
  id: serial("id").primaryKey(),
  product: text("product").notNull().default(""),
  function: text("function").notNull().default(""),
  owner: text("owner").notNull().default(""),
  lead: text("lead").notNull().default(""),
  severity: text("severity").notNull(),
  title: text("title").notNull(),
  // Lifecycle timestamps (UTC). Only impactStart is required; null on the
  // others means "still open" or "unknown". Durations are computed in code.
  impactStart: timestamp("impact_start", { withTimezone: true }).notNull(),
  detectedAt: timestamp("detected_at", { withTimezone: true }),
  acknowledgedAt: timestamp("acknowledged_at", { withTimezone: true }),
  engagedAt: timestamp("engaged_at", { withTimezone: true }),
  mitigatedAt: timestamp("mitigated_at", { withTimezone: true }),
  resolvedAt: timestamp("resolved_at", { withTimezone: true }),
  // Where each timestamp came from: manual | betterstack | datadog | estimated
  impactStartSource: text("impact_start_source").notNull().default("manual"),
  detectedSource: text("detected_source").notNull().default("manual"),
  acknowledgedSource: text("acknowledged_source").notNull().default("manual"),
  engagedSource: text("engaged_source").notNull().default("manual"),
  mitigatedSource: text("mitigated_source").notNull().default("manual"),
  resolvedSource: text("resolved_source").notNull().default("manual"),
  // Classification. Enum-like values are plain text validated by Zod (not
  // Postgres enums), so adding a value later needs no migration.
  audience: text("audience").notNull(),                // internal | external | both
  impactLevel: text("impact_level").notNull(),         // none | degraded | outage
  detectionMethod: text("detection_method").notNull(), // datadog | betterstack | internal_tooling | internal_team_member | client_report | partner_report
  detectionDetail: text("detection_detail").default(""),
  cause: text("cause").notNull().default(""),
  rootCauseCategory: text("root_cause_category").notNull().default("unknown"),
  vendor: text("vendor").default(""),
  dasCaused: boolean("das_caused").notNull().default(false),
  deployTriggered: boolean("deploy_triggered"), // null = unknown
  // Recurring = the same underlying root cause caused an earlier incident.
  recurring: boolean("recurring").notNull().default(false),
  // Optional link to that earlier incident. Deleting it clears the link.
  relatedIncidentId: integer("related_incident_id").references((): AnyPgColumn => incidents.id, { onDelete: "set null" }),
  postmortemUrl: text("postmortem_url").default(""),
  // Set when the incident was created from a Better Stack status report
  // (lib/betterstackSync.ts). Unique, so one report never makes two incidents.
  betterstackReportId: text("betterstack_report_id").unique(),
  // True for incidents the sync created: an Admin still has to fill in what
  // Better Stack can't know. Saving the incident in the edit form clears it.
  needsTriage: boolean("needs_triage").notNull().default(false),
  createdAt: timestamp("created_at").notNull().default(sql`now()`),
  updatedAt: timestamp("updated_at").notNull().default(sql`now()`),
}, (t) => [
  index("incidents_impact_start_idx").on(t.impactStart),
  index("incidents_product_idx").on(t.product),
  index("incidents_severity_idx").on(t.severity),
  index("incidents_related_incident_idx").on(t.relatedIncidentId),
]);

// Root-cause categories an incident can be filed under (plan section 9.4).
// Stored as data so Admins can add one without a code change. The migration
// inserts the original 7. incidents.root_cause_category holds `value`; the API
// checks that it exists. Never delete a row: set active = false to hide it
// from the form, and old incidents keep their category. "unknown" is the
// default and must stay active.
export const rootCauseCategories = pgTable("root_cause_categories", {
  value: text("value").primaryKey(),            // slug, e.g. "credentials_expiration"; never changes
  label: text("label").notNull(),               // shown in the UI; safe to rename
  description: text("description").notNull().default(""),
  sortOrder: integer("sort_order").notNull().default(0),
  active: boolean("active").notNull().default(true),
  createdAt: timestamp("created_at").notNull().default(sql`now()`),
});

// Better Stack status reports whose portal incident an Admin deleted. The sync
// skips them, so a deliberately deleted incident is not created again.
export const betterstackIgnoredReports = pgTable("betterstack_ignored_reports", {
  reportId: text("report_id").primaryKey(),
  title: text("title").notNull().default(""), // the deleted incident's title, for reference
  ignoredAt: timestamp("ignored_at", { withTimezone: true }).notNull().default(sql`now()`),
});

export const users = pgTable("users", {
  id: serial("id").primaryKey(),
  email: text("email").notNull().unique(),
  name: text("name").notNull().default(""),
  role: text("role").notNull().default("Viewer"),
  createdAt: timestamp("created_at").notNull().default(sql`now()`),
  updatedAt: timestamp("updated_at").notNull().default(sql`now()`),
});

export type IncidentRow = typeof incidents.$inferSelect;
export type NewIncident = typeof incidents.$inferInsert;
export type RootCauseCategoryRow = typeof rootCauseCategories.$inferSelect;
export type UserRow = typeof users.$inferSelect;
export type NewUser = typeof users.$inferInsert;
