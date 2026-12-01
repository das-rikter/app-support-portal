import { boolean, index, pgTable, serial, text, timestamp } from "drizzle-orm/pg-core";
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
  mitigatedAt: timestamp("mitigated_at", { withTimezone: true }),
  resolvedAt: timestamp("resolved_at", { withTimezone: true }),
  // Where each timestamp came from: manual | betterstack | datadog | estimated
  impactStartSource: text("impact_start_source").notNull().default("manual"),
  detectedSource: text("detected_source").notNull().default("manual"),
  acknowledgedSource: text("acknowledged_source").notNull().default("manual"),
  mitigatedSource: text("mitigated_source").notNull().default("manual"),
  resolvedSource: text("resolved_source").notNull().default("manual"),
  alerted: boolean("alerted").notNull().default(false),
  alertSrc: text("alert_src").notNull().default(""),
  cause: text("cause").notNull().default(""),
  dasCaused: boolean("das_caused").notNull().default(false),
  rootCauseCategory: text("root_cause_category").default(""),
  deployTriggered: boolean("deploy_triggered"), // null = unknown
  postmortemUrl: text("postmortem_url").default(""),
  createdAt: timestamp("created_at").notNull().default(sql`now()`),
  updatedAt: timestamp("updated_at").notNull().default(sql`now()`),
}, (t) => [
  index("incidents_impact_start_idx").on(t.impactStart),
  index("incidents_product_idx").on(t.product),
  index("incidents_severity_idx").on(t.severity),
]);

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
export type UserRow = typeof users.$inferSelect;
export type NewUser = typeof users.$inferInsert;
