// SAMPLE DATA ONLY. These rows are fake and exist so the incident tracker and
// metric views have something to show in local development. Every title starts
// with "[SAMPLE]". Timestamps are ISO 8601 UTC (Phoenix local time = UTC - 7h).
import type { Audience, DetectionMethod, ImpactLevel } from "@/lib/incidentClassification";
import type { RootCauseCategory } from "@/lib/rootCauseCategories";
import type { TimestampSource } from "@/types/incident";

export interface SeedIncident {
  product: string; function: string; owner: string; lead: string;
  severity: "P1" | "P2" | "P3" | "P4";
  title: string;
  impactStart: string;
  detectedAt: string | null;
  acknowledgedAt: string | null;
  engagedAt: string | null;
  mitigatedAt: string | null;
  resolvedAt: string | null;
  impactStartSource: TimestampSource;
  detectedSource: TimestampSource;
  acknowledgedSource: TimestampSource;
  engagedSource: TimestampSource;
  mitigatedSource: TimestampSource;
  resolvedSource: TimestampSource;
  audience: Audience;
  impactLevel: ImpactLevel;
  detectionMethod: DetectionMethod;
  detectionDetail: string;
  cause: string;
  rootCauseCategory: RootCauseCategory;
  vendor: string;
  dasCaused: boolean;
  deployTriggered: boolean | null;
  recurring: boolean;
  /** Title of the earlier sample this one recurs from. db/seed.ts turns it into relatedIncidentId. */
  relatedToTitle: string | null;
  postmortemUrl: string;
}

const MANUAL = {
  impactStartSource: "manual", detectedSource: "manual", acknowledgedSource: "manual",
  engagedSource: "manual", mitigatedSource: "manual", resolvedSource: "manual",
} as const;

const PEOPLE = { owner: "Sample Owner", lead: "Sample Lead" };

export const SAMPLE_INCIDENTS: SeedIncident[] = [
  // 1. Alert-detected UI outage. MTTD 4m, MTTA 6m, engage 5m, mitigate 45m, resolve 4h.
  {
    product: "Sample Product A", function: "Dashboard UI", ...PEOPLE,
    severity: "P2", title: "[SAMPLE] Dashboard UI returning blank page",
    impactStart: "2026-03-10T16:00:00.000Z",
    detectedAt: "2026-03-10T16:04:00.000Z",
    acknowledgedAt: "2026-03-10T16:10:00.000Z",
    engagedAt: "2026-03-10T16:15:00.000Z",
    mitigatedAt: "2026-03-10T16:45:00.000Z",
    resolvedAt: "2026-03-10T20:00:00.000Z",
    ...MANUAL, detectedSource: "datadog",
    audience: "external", impactLevel: "outage", detectionMethod: "datadog", detectionDetail: "",
    cause: "Frontend", rootCauseCategory: "infrastructure", vendor: "",
    dasCaused: true, deployTriggered: false, recurring: false, relatedToTitle: null, postmortemUrl: "",
  },
  // 2. Partner-reported, about 24h to detect. MTTD 24h, MTTA 20m, engage 40m, mitigate 26h, resolve 75h.
  {
    product: "Sample Product B", function: "Review Ingestion", ...PEOPLE,
    severity: "P3", title: "[SAMPLE] Partner reports missing reviews",
    impactStart: "2026-03-14T15:00:00.000Z",
    detectedAt: "2026-03-15T15:00:00.000Z",
    acknowledgedAt: "2026-03-15T15:20:00.000Z",
    engagedAt: "2026-03-15T16:00:00.000Z",
    mitigatedAt: "2026-03-15T17:00:00.000Z",
    resolvedAt: "2026-03-17T18:00:00.000Z",
    ...MANUAL, impactStartSource: "estimated",
    audience: "external", impactLevel: "degraded", detectionMethod: "partner_report", detectionDetail: "Sample Partner support ticket",
    cause: "Partner API", rootCauseCategory: "vendor", vendor: "Sample Partner",
    dasCaused: false, deployTriggered: null, recurring: false, relatedToTitle: null, postmortemUrl: "",
  },
  // 3. Still open: everything after impact start is null, so the metrics skip it.
  {
    product: "Sample Product C", function: "Lead Processing", ...PEOPLE,
    severity: "P1", title: "[SAMPLE] Open incident, still investigating",
    impactStart: "2026-03-25T18:30:00.000Z",
    detectedAt: null, acknowledgedAt: null, engagedAt: null, mitigatedAt: null, resolvedAt: null,
    ...MANUAL,
    audience: "internal", impactLevel: "outage", detectionMethod: "internal_team_member", detectionDetail: "",
    cause: "", rootCauseCategory: "unknown", vendor: "",
    dasCaused: false, deployTriggered: null, recurring: false, relatedToTitle: null, postmortemUrl: "",
  },
  // 4. Deploy-triggered, mitigated by rollback, has a postmortem link.
  //    MTTD 2m, MTTA 3m, engage 5m, mitigate 30m, resolve 18h50m. Crosses UTC midnight.
  {
    product: "Sample Product A", function: "Login", ...PEOPLE,
    severity: "P1", title: "[SAMPLE] Login failures after release",
    impactStart: "2026-03-20T22:10:00.000Z",
    detectedAt: "2026-03-20T22:12:00.000Z",
    acknowledgedAt: "2026-03-20T22:15:00.000Z",
    engagedAt: "2026-03-20T22:20:00.000Z",
    mitigatedAt: "2026-03-20T22:40:00.000Z",
    resolvedAt: "2026-03-21T17:00:00.000Z",
    ...MANUAL, detectedSource: "betterstack",
    audience: "external", impactLevel: "outage", detectionMethod: "betterstack", detectionDetail: "",
    cause: "Code Change", rootCauseCategory: "change", vendor: "",
    dasCaused: true, deployTriggered: true, recurring: false, relatedToTitle: null,
    postmortemUrl: "https://example.com/postmortems/sample-login-failures",
  },
  // 5. Out-of-order timestamps (resolved before mitigated) to exercise the
  //    warnings and the Fix list. Not a realistic incident.
  {
    product: "Sample Product B", function: "Emails", ...PEOPLE,
    severity: "P4", title: "[SAMPLE] Out-of-order timestamps (data entry error)",
    impactStart: "2026-04-02T14:00:00.000Z",
    detectedAt: "2026-04-02T14:10:00.000Z",
    acknowledgedAt: "2026-04-02T14:15:00.000Z",
    engagedAt: "2026-04-02T14:20:00.000Z",
    mitigatedAt: "2026-04-02T16:00:00.000Z",
    resolvedAt: "2026-04-02T15:00:00.000Z",
    ...MANUAL,
    audience: "internal", impactLevel: "degraded", detectionMethod: "internal_team_member", detectionDetail: "",
    cause: "Server", rootCauseCategory: "infrastructure", vendor: "",
    dasCaused: false, deployTriggered: false, recurring: false, relatedToTitle: null, postmortemUrl: "",
  },
  // 6. No user impact (impact level "none"), still an incident and still in the metrics.
  //    MTTD 5m, MTTA 5m, engage 10m, mitigate 45m, resolve 1h30m.
  {
    product: "Sample Product C", function: "Worker Hosts", ...PEOPLE,
    severity: "P4", title: "[SAMPLE] Disk filling on worker host (no user impact)",
    impactStart: "2026-04-10T15:00:00.000Z",
    detectedAt: "2026-04-10T15:05:00.000Z",
    acknowledgedAt: "2026-04-10T15:10:00.000Z",
    engagedAt: "2026-04-10T15:20:00.000Z",
    mitigatedAt: "2026-04-10T15:45:00.000Z",
    resolvedAt: "2026-04-10T16:30:00.000Z",
    ...MANUAL, detectedSource: "datadog",
    audience: "internal", impactLevel: "none", detectionMethod: "datadog", detectionDetail: "",
    cause: "Disk space", rootCauseCategory: "capacity", vendor: "",
    dasCaused: true, deployTriggered: false, recurring: false, relatedToTitle: null, postmortemUrl: "",
  },
  // 7. Recurring: same root cause (a bad release) as sample 4, and linked to it.
  //    MTTD 3m, MTTA 2m, engage 10m, mitigate 35m, resolve 19h.
  {
    product: "Sample Product A", function: "Login", ...PEOPLE,
    severity: "P2", title: "[SAMPLE] Login failures after release (recurrence)",
    impactStart: "2026-05-05T20:00:00.000Z",
    detectedAt: "2026-05-05T20:03:00.000Z",
    acknowledgedAt: "2026-05-05T20:05:00.000Z",
    engagedAt: "2026-05-05T20:15:00.000Z",
    mitigatedAt: "2026-05-05T20:35:00.000Z",
    resolvedAt: "2026-05-06T15:00:00.000Z",
    ...MANUAL, detectedSource: "betterstack",
    audience: "external", impactLevel: "degraded", detectionMethod: "betterstack", detectionDetail: "",
    cause: "Code Change", rootCauseCategory: "change", vendor: "",
    dasCaused: true, deployTriggered: true, recurring: true,
    relatedToTitle: "[SAMPLE] Login failures after release", postmortemUrl: "",
  },
];
