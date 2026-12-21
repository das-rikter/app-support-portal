import { z } from "zod";
import { AUDIENCE_VALUES, DETECTION_METHOD_VALUES, IMPACT_LEVEL_VALUES } from "@/lib/incidentClassification";
import { DEFAULT_ROOT_CAUSE_CATEGORY } from "@/lib/rootCauseCategories";
import { TIMESTAMP_SOURCES } from "@/types/incident";

// --- Shared primitives ---

export const IdSchema = z.uuid();

export const DateRangeSchema = z.object({
  from: z.iso.datetime(),
  to: z.iso.datetime(),
});

// --- Bug Report ---

export const BugReportSchema = z.object({
  id: z.uuid(),
  title: z.string().min(1, "Title is required").max(200),
  description: z.string().min(1, "Description is required"),
  severity: z.enum(["low", "medium", "high", "critical"]),
  status: z.enum(["open", "in_progress", "resolved", "closed"]),
  weekOf: z.iso.datetime(),
  reportedBy: z.email(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

export type BugReport = z.infer<typeof BugReportSchema>;

export const CreateBugReportFormSchema = BugReportSchema.pick({
  title: true,
  description: true,
  severity: true,
}).extend({
  weekOf: z.date({ error: "Week is required" }),
});

export type CreateBugReportForm = z.infer<typeof CreateBugReportFormSchema>;

// --- Incident ---

export const IncidentSchema = z.object({
  id: z.uuid(),
  title: z.string().min(1, "Title is required").max(200),
  summary: z.string().optional(),
  severity: z.enum(["P1", "P2", "P3", "P4"]),
  status: z.enum(["open", "investigating", "mitigated", "resolved"]),
  startedAt: z.iso.datetime(),
  resolvedAt: z.iso.datetime().nullable(),
  assignee: z.email().optional(),
  createdAt: z.iso.datetime(),
});

export type Incident = z.infer<typeof IncidentSchema>;

export const CreateIncidentFormSchema = IncidentSchema.pick({
  title: true,
  summary: true,
  severity: true,
}).extend({
  assignee: z.email("Invalid email").optional().or(z.literal("")),
});

export type CreateIncidentForm = z.infer<typeof CreateIncidentFormSchema>;

// --- Jira ---

const JiraUserSchema = z.object({
  displayName: z.string(),
  emailAddress: z.string().optional(),
}).nullish();

const JiraLinkedIssueSchema = z.object({
  id: z.string(),
  key: z.string(),
  fields: z.object({
    summary: z.string(),
    status: z.object({ name: z.string() }),
    priority: z.object({ name: z.string() }).nullish(),
    issuetype: z.object({ name: z.string() }),
  }),
}).optional();

const JiraIssueLinkSchema = z.object({
  id: z.string(),
  type: z.object({
    name: z.string(),
    inward: z.string(),
    outward: z.string(),
  }),
  inwardIssue: JiraLinkedIssueSchema,
  outwardIssue: JiraLinkedIssueSchema,
});

export const JiraIssueSchema = z.object({
  id: z.string(),
  key: z.string(),
  fields: z.object({
    summary: z.string(),
    status: z.object({ name: z.string() }),
    priority: z.object({ name: z.string() }).nullish(),
    assignee: JiraUserSchema,
    reporter: JiraUserSchema,
    created: z.string(),
    updated: z.string(),
    issuetype: z.object({ name: z.string() }),
    project: z.object({
      key: z.string(),
      name: z.string(),
    }),
    issuelinks: JiraIssueLinkSchema.array().optional(),
    customfield_10022: z.array(z.object({
      id: z.number(),
      name: z.string(),
      state: z.string(),
      startDate: z.string().optional(),
      endDate: z.string().optional(),
    })).nullish(),
  }).transform(({ customfield_10022, ...rest }) => ({
    ...rest,
    sprint: customfield_10022,
  })),
});

export type JiraIssue = z.infer<typeof JiraIssueSchema>;

export const JiraSearchResultSchema = z.object({
  issues: JiraIssueSchema.array(),
  nextPageToken: z.string().optional(),
  isLast: z.boolean().optional(),
});

export type JiraSearchResult = z.infer<typeof JiraSearchResultSchema>;

// --- DB-backed Incident (PostgreSQL) ---

const timestampSource = z.enum(TIMESTAMP_SOURCES);

// ISO 8601 UTC datetime string, e.g. "2026-01-31T18:30:00.000Z".
// Nullable timestamps: null = still open or unknown.
const isoTimestamp = z.iso.datetime();
const nullableIsoTimestamp = isoTimestamp.nullable();

// https URL or empty string. Order checks on the timestamps are NOT done in
// Zod on purpose: they are warnings in the UI (see getTimestampOrderWarnings
// in lib/incidentMetrics.ts), and Zod errors would make the server reject the save.
const postmortemUrl = z.union([
  z.literal(""),
  z.url({ protocol: /^https$/, error: "Must be an https:// URL" }),
]);

const audience = z.enum(AUDIENCE_VALUES, { error: "Pick an audience" });
const impactLevel = z.enum(IMPACT_LEVEL_VALUES, { error: "Pick an impact level" });
const detectionMethod = z.enum(DETECTION_METHOD_VALUES, { error: "Pick a detection method" });
// Root-cause categories are data (root_cause_categories table), so Zod only
// checks the shape; the API routes check that the value exists.
const rootCauseCategory = z.string().min(1, "Pick a root-cause category");

export const DbIncidentSchema = z.object({
  id: z.number(),
  product: z.string(),
  function: z.string(),
  owner: z.string(),
  lead: z.string(),
  severity: z.enum(["P1", "P2", "P3", "P4"]),
  title: z.string(),
  impactStart: isoTimestamp,
  detectedAt: nullableIsoTimestamp,
  acknowledgedAt: nullableIsoTimestamp,
  engagedAt: nullableIsoTimestamp,
  mitigatedAt: nullableIsoTimestamp,
  resolvedAt: nullableIsoTimestamp,
  impactStartSource: timestampSource,
  detectedSource: timestampSource,
  acknowledgedSource: timestampSource,
  engagedSource: timestampSource,
  mitigatedSource: timestampSource,
  resolvedSource: timestampSource,
  audience,
  impactLevel,
  detectionMethod,
  detectionDetail: z.string(),
  cause: z.string(),
  rootCauseCategory,
  vendor: z.string(),
  dasCaused: z.boolean(),
  deployTriggered: z.boolean().nullable(),
  recurring: z.boolean(),
  relatedIncidentId: z.number().int().nullable(),
  postmortemUrl: z.string(),
  betterstackReportId: z.string().nullable(),
  needsTriage: z.boolean(),
  alerted: z.boolean(), // derived, not stored
});

export type DbIncident = z.infer<typeof DbIncidentSchema>;

export const IncidentFormSchema = z
  .object({
    product: z.string().min(1, "Product is required"),
    function: z.string().default(""),
    owner: z.string().default(""),
    lead: z.string().default(""),
    severity: z.enum(["P1", "P2", "P3", "P4"]),
    title: z.string().min(1, "Title is required"),
    impactStart: isoTimestamp,
    detectedAt: nullableIsoTimestamp.default(null),
    acknowledgedAt: nullableIsoTimestamp.default(null),
    engagedAt: nullableIsoTimestamp.default(null),
    mitigatedAt: nullableIsoTimestamp.default(null),
    resolvedAt: nullableIsoTimestamp.default(null),
    impactStartSource: timestampSource.default("manual"),
    detectedSource: timestampSource.default("manual"),
    acknowledgedSource: timestampSource.default("manual"),
    engagedSource: timestampSource.default("manual"),
    mitigatedSource: timestampSource.default("manual"),
    resolvedSource: timestampSource.default("manual"),
    audience,
    impactLevel,
    detectionMethod,
    detectionDetail: z.string().default(""),
    cause: z.string().default(""),
    rootCauseCategory: rootCauseCategory.default(DEFAULT_ROOT_CAUSE_CATEGORY),
    vendor: z.string().default(""),
    dasCaused: z.boolean().default(false),
    deployTriggered: z.boolean().nullable().default(null), // null = unknown
    recurring: z.boolean().default(false),
    relatedIncidentId: z.number().int().positive().nullable().default(null),
    postmortemUrl: postmortemUrl.default(""),
  })
  // Real validation (blocks the save), unlike the timestamp order checks:
  // linking to an earlier incident only makes sense for a recurring one.
  // "Not its own id" and "the linked incident is earlier" need the database,
  // so the API routes check those.
  .superRefine((form, ctx) => {
    if (form.relatedIncidentId !== null && !form.recurring) {
      ctx.addIssue({
        code: "custom",
        path: ["relatedIncidentId"],
        message: "A related incident can only be set when Recurring is checked",
      });
    }
  });

export type IncidentForm = z.infer<typeof IncidentFormSchema>;

// POST /api/root-cause-categories. The value is made from the label on the server.
export const NewRootCauseCategorySchema = z.object({
  label: z.string().trim().min(1, "Name is required").max(60, "Keep the name under 60 characters"),
  description: z.string().trim().max(300, "Keep the description under 300 characters").default(""),
});

export type NewRootCauseCategory = z.infer<typeof NewRootCauseCategorySchema>;

// --- User ---

export const UserSchema = z.object({
  id: z.number(),
  email: z.string().email(),
  name: z.string(),
  role: z.enum(["Admin", "Viewer"]),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export type AppUser = z.infer<typeof UserSchema>;

// --- Jira ---

export const JiraProjectSchema = z.object({
  id: z.string(),
  key: z.string(),
  name: z.string(),
  lead: z.object({
    accountId: z.string(),
    displayName: z.string(),
    active: z.boolean(),
  }).optional(),
});

export type JiraProject = z.infer<typeof JiraProjectSchema>;
