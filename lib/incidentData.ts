// SAMPLE DATA ONLY. These rows are fake and exist so the incident tracker and
// metric views have something to show in local development. Every title starts
// with "[SAMPLE]". Timestamps are ISO 8601 UTC (Phoenix local time = UTC - 7h).
import type { TimestampSource } from "@/types/incident";

export interface SeedIncident {
  product: string; function: string; owner: string; lead: string;
  severity: "P1" | "P2" | "P3" | "P4";
  title: string;
  impactStart: string;
  detectedAt: string | null;
  acknowledgedAt: string | null;
  mitigatedAt: string | null;
  resolvedAt: string | null;
  impactStartSource: TimestampSource;
  detectedSource: TimestampSource;
  acknowledgedSource: TimestampSource;
  mitigatedSource: TimestampSource;
  resolvedSource: TimestampSource;
  alerted: boolean; alertSrc: string; cause: string; dasCaused: boolean;
  rootCauseCategory: string;
  deployTriggered: boolean | null;
  postmortemUrl: string;
}

export const SAMPLE_INCIDENTS: SeedIncident[] = [
  // 1. Alert-detected UI outage. MTTD 4m, MTTA 6m, mitigate 45m, resolve 4h.
  {
    product: "Sample Product A", function: "Dashboard UI", owner: "Sample Owner", lead: "Sample Lead",
    severity: "P2", title: "[SAMPLE] Dashboard UI returning blank page",
    impactStart: "2026-03-10T16:00:00.000Z",
    detectedAt: "2026-03-10T16:04:00.000Z",
    acknowledgedAt: "2026-03-10T16:10:00.000Z",
    mitigatedAt: "2026-03-10T16:45:00.000Z",
    resolvedAt: "2026-03-10T20:00:00.000Z",
    impactStartSource: "manual", detectedSource: "datadog", acknowledgedSource: "manual",
    mitigatedSource: "manual", resolvedSource: "manual",
    alerted: true, alertSrc: "Datadog", cause: "Frontend", dasCaused: true,
    rootCauseCategory: "", deployTriggered: false, postmortemUrl: "",
  },
  // 2. Partner-reported, about 24h to detect. MTTD 24h, MTTA 20m, mitigate 26h, resolve 75h.
  {
    product: "Sample Product B", function: "Review Ingestion", owner: "Sample Owner", lead: "Sample Lead",
    severity: "P3", title: "[SAMPLE] Partner reports missing reviews",
    impactStart: "2026-03-14T15:00:00.000Z",
    detectedAt: "2026-03-15T15:00:00.000Z",
    acknowledgedAt: "2026-03-15T15:20:00.000Z",
    mitigatedAt: "2026-03-15T17:00:00.000Z",
    resolvedAt: "2026-03-17T18:00:00.000Z",
    impactStartSource: "estimated", detectedSource: "manual", acknowledgedSource: "manual",
    mitigatedSource: "manual", resolvedSource: "manual",
    alerted: false, alertSrc: "External Client", cause: "Partner", dasCaused: false,
    rootCauseCategory: "", deployTriggered: null, postmortemUrl: "",
  },
  // 3. Still open: everything after impact start is null, so metrics skip it.
  {
    product: "Sample Product C", function: "Lead Processing", owner: "Sample Owner", lead: "Sample Lead",
    severity: "P1", title: "[SAMPLE] Open incident, still investigating",
    impactStart: "2026-03-25T18:30:00.000Z",
    detectedAt: null, acknowledgedAt: null, mitigatedAt: null, resolvedAt: null,
    impactStartSource: "manual", detectedSource: "manual", acknowledgedSource: "manual",
    mitigatedSource: "manual", resolvedSource: "manual",
    alerted: false, alertSrc: "", cause: "", dasCaused: false,
    rootCauseCategory: "", deployTriggered: null, postmortemUrl: "",
  },
  // 4. Deploy-triggered, mitigated by rollback, has a postmortem link.
  //    MTTD 2m, MTTA 3m, mitigate 30m, resolve 18h50m. Crosses UTC midnight.
  {
    product: "Sample Product A", function: "Login", owner: "Sample Owner", lead: "Sample Lead",
    severity: "P1", title: "[SAMPLE] Login failures after release",
    impactStart: "2026-03-20T22:10:00.000Z",
    detectedAt: "2026-03-20T22:12:00.000Z",
    acknowledgedAt: "2026-03-20T22:15:00.000Z",
    mitigatedAt: "2026-03-20T22:40:00.000Z",
    resolvedAt: "2026-03-21T17:00:00.000Z",
    impactStartSource: "manual", detectedSource: "betterstack", acknowledgedSource: "manual",
    mitigatedSource: "manual", resolvedSource: "manual",
    alerted: true, alertSrc: "Better Stack", cause: "Code Change", dasCaused: true,
    rootCauseCategory: "", deployTriggered: true,
    postmortemUrl: "https://example.com/postmortems/sample-login-failures",
  },
  // 5. Out-of-order timestamps (resolved before mitigated) to exercise the
  //    form warning and negative-duration flagging. Not a realistic incident.
  {
    product: "Sample Product B", function: "Emails", owner: "Sample Owner", lead: "Sample Lead",
    severity: "P4", title: "[SAMPLE] Out-of-order timestamps (data entry error)",
    impactStart: "2026-04-02T14:00:00.000Z",
    detectedAt: "2026-04-02T14:10:00.000Z",
    acknowledgedAt: "2026-04-02T14:15:00.000Z",
    mitigatedAt: "2026-04-02T16:00:00.000Z",
    resolvedAt: "2026-04-02T15:00:00.000Z",
    impactStartSource: "manual", detectedSource: "manual", acknowledgedSource: "manual",
    mitigatedSource: "manual", resolvedSource: "manual",
    alerted: false, alertSrc: "Internal Team Member", cause: "Server", dasCaused: false,
    rootCauseCategory: "", deployTriggered: false, postmortemUrl: "",
  },
];
