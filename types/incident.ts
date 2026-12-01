// Where a timestamp value came from. Every lifecycle timestamp has one.
export const TIMESTAMP_SOURCES = ['manual', 'betterstack', 'datadog', 'estimated'] as const;
export type TimestampSource = (typeof TIMESTAMP_SOURCES)[number];

export interface Incident {
  id?: number;
  product: string;
  function: string;
  owner: string;
  lead: string;
  severity: 'P1' | 'P2' | 'P3' | 'P4';
  title: string;

  // Lifecycle timestamps as ISO 8601 UTC strings (e.g. "2026-01-31T18:30:00.000Z").
  // null = still open or unknown. Durations (MTTD etc.) are computed in
  // lib/incidentMetrics.ts, never stored.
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

  alerted: boolean;
  alertSrc: string;
  cause: string;
  dasCaused: boolean;

  rootCauseCategory: string;
  deployTriggered: boolean | null; // null = unknown
  postmortemUrl: string;           // https URL or ""
}

export type IncidentView = 'overview' | 'products' | 'process' | 'incidents';
