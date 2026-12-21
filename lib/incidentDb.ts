import type { IncidentRow } from "@/db/schema";
import { isAlerted } from "@/lib/incidentClassification";
import type { Incident, TimestampSource } from "@/types/incident";
import type { IncidentForm } from "@/schemas";

// Database stores timestamptz; Drizzle gives us JS Dates. The API and the UI
// use ISO strings, so convert at this boundary.
function toIso(d: Date | null): string | null {
  return d ? d.toISOString() : null;
}

export function rowToIncident(row: IncidentRow): Incident {
  return {
    id: row.id,
    product: row.product,
    function: row.function,
    owner: row.owner,
    lead: row.lead,
    severity: row.severity as Incident["severity"],
    title: row.title,
    impactStart: row.impactStart.toISOString(),
    detectedAt: toIso(row.detectedAt),
    acknowledgedAt: toIso(row.acknowledgedAt),
    engagedAt: toIso(row.engagedAt),
    mitigatedAt: toIso(row.mitigatedAt),
    resolvedAt: toIso(row.resolvedAt),
    impactStartSource: row.impactStartSource as TimestampSource,
    detectedSource: row.detectedSource as TimestampSource,
    acknowledgedSource: row.acknowledgedSource as TimestampSource,
    engagedSource: row.engagedSource as TimestampSource,
    mitigatedSource: row.mitigatedSource as TimestampSource,
    resolvedSource: row.resolvedSource as TimestampSource,
    // Text columns validated by Zod on the way in, so the casts are safe.
    audience: row.audience as Incident["audience"],
    impactLevel: row.impactLevel as Incident["impactLevel"],
    detectionMethod: row.detectionMethod as Incident["detectionMethod"],
    detectionDetail: row.detectionDetail ?? "",
    cause: row.cause,
    rootCauseCategory: row.rootCauseCategory as Incident["rootCauseCategory"],
    vendor: row.vendor ?? "",
    dasCaused: row.dasCaused,
    deployTriggered: row.deployTriggered,
    recurring: row.recurring,
    relatedIncidentId: row.relatedIncidentId,
    postmortemUrl: row.postmortemUrl ?? "",
    betterstackReportId: row.betterstackReportId,
    needsTriage: row.needsTriage,
    alerted: isAlerted(row.detectionMethod), // derived, not stored
  };
}

// Incident -> form values. Timestamps stay as ISO strings; the modal handles
// showing them in local time and converting back on submit.
export function incidentToFormValues(inc: Incident): IncidentForm {
  return {
    product: inc.product,
    function: inc.function,
    owner: inc.owner,
    lead: inc.lead,
    severity: inc.severity,
    title: inc.title,
    impactStart: inc.impactStart,
    detectedAt: inc.detectedAt,
    acknowledgedAt: inc.acknowledgedAt,
    engagedAt: inc.engagedAt,
    mitigatedAt: inc.mitigatedAt,
    resolvedAt: inc.resolvedAt,
    impactStartSource: inc.impactStartSource,
    detectedSource: inc.detectedSource,
    acknowledgedSource: inc.acknowledgedSource,
    engagedSource: inc.engagedSource,
    mitigatedSource: inc.mitigatedSource,
    resolvedSource: inc.resolvedSource,
    audience: inc.audience,
    impactLevel: inc.impactLevel,
    detectionMethod: inc.detectionMethod,
    detectionDetail: inc.detectionDetail,
    cause: inc.cause,
    rootCauseCategory: inc.rootCauseCategory,
    vendor: inc.vendor,
    dasCaused: inc.dasCaused,
    deployTriggered: inc.deployTriggered,
    recurring: inc.recurring,
    relatedIncidentId: inc.relatedIncidentId,
    postmortemUrl: inc.postmortemUrl,
  };
}

function toDate(iso: string | null): Date | null {
  return iso ? new Date(iso) : null;
}

// Used by the create and edit routes. betterstackReportId is left out so an edit
// never unlinks the status report. needsTriage is always false here: saving the
// form is how an Admin finishes triage.
export function formToInsert(form: IncidentForm): Omit<IncidentRow, "id" | "createdAt" | "updatedAt" | "betterstackReportId"> {
  return {
    product: form.product,
    function: form.function,
    owner: form.owner,
    lead: form.lead,
    severity: form.severity,
    title: form.title,
    impactStart: new Date(form.impactStart),
    detectedAt: toDate(form.detectedAt),
    acknowledgedAt: toDate(form.acknowledgedAt),
    engagedAt: toDate(form.engagedAt),
    mitigatedAt: toDate(form.mitigatedAt),
    resolvedAt: toDate(form.resolvedAt),
    impactStartSource: form.impactStartSource,
    detectedSource: form.detectedSource,
    acknowledgedSource: form.acknowledgedSource,
    engagedSource: form.engagedSource,
    mitigatedSource: form.mitigatedSource,
    resolvedSource: form.resolvedSource,
    audience: form.audience,
    impactLevel: form.impactLevel,
    detectionMethod: form.detectionMethod,
    detectionDetail: form.detectionDetail,
    cause: form.cause,
    rootCauseCategory: form.rootCauseCategory,
    vendor: form.vendor,
    dasCaused: form.dasCaused,
    deployTriggered: form.deployTriggered,
    recurring: form.recurring,
    relatedIncidentId: form.relatedIncidentId,
    postmortemUrl: form.postmortemUrl,
    needsTriage: false,
  };
}
