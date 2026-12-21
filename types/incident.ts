import type { Audience, DetectionMethod, ImpactLevel } from '@/lib/incidentClassification';
import type { RootCauseCategory } from '@/lib/rootCauseCategories';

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
  acknowledgedAt: string | null; // a human saw the signal and took ownership
  engagedAt: string | null;      // a human actually began validating and responding
  mitigatedAt: string | null;
  resolvedAt: string | null;

  impactStartSource: TimestampSource;
  detectedSource: TimestampSource;
  acknowledgedSource: TimestampSource;
  engagedSource: TimestampSource;
  mitigatedSource: TimestampSource;
  resolvedSource: TimestampSource;

  // Classification (values in lib/incidentClassification.ts and lib/rootCauseCategories.ts)
  audience: Audience;
  impactLevel: ImpactLevel;
  detectionMethod: DetectionMethod;
  detectionDetail: string;       // e.g. which internal tool, which client
  cause: string;                 // specific root cause, e.g. "Disk space", "DNS"
  rootCauseCategory: RootCauseCategory;
  vendor: string;                // third party involved, as cause or trigger
  dasCaused: boolean;            // internally caused
  deployTriggered: boolean | null; // null = unknown
  recurring: boolean;            // same underlying root cause as an earlier incident
  relatedIncidentId: number | null;
  postmortemUrl: string;         // https URL or ""

  // Better Stack sync (lib/betterstackSync.ts). Not part of the edit form.
  betterstackReportId: string | null; // the status report this incident was created from
  needsTriage: boolean;               // created by the sync; an Admin must complete it

  /** Derived, not stored: detected by a monitoring system (see isAlerted). */
  alerted: boolean;
}

export type IncidentView = 'overview' | 'products' | 'process';
