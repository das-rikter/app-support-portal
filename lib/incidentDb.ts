import type { IncidentRow } from "@/db/schema";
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
    mitigatedAt: toIso(row.mitigatedAt),
    resolvedAt: toIso(row.resolvedAt),
    impactStartSource: row.impactStartSource as TimestampSource,
    detectedSource: row.detectedSource as TimestampSource,
    acknowledgedSource: row.acknowledgedSource as TimestampSource,
    mitigatedSource: row.mitigatedSource as TimestampSource,
    resolvedSource: row.resolvedSource as TimestampSource,
    alerted: row.alerted,
    alertSrc: row.alertSrc,
    cause: row.cause,
    dasCaused: row.dasCaused,
    rootCauseCategory: row.rootCauseCategory ?? "",
    deployTriggered: row.deployTriggered,
    postmortemUrl: row.postmortemUrl ?? "",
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
    mitigatedAt: inc.mitigatedAt,
    resolvedAt: inc.resolvedAt,
    impactStartSource: inc.impactStartSource,
    detectedSource: inc.detectedSource,
    acknowledgedSource: inc.acknowledgedSource,
    mitigatedSource: inc.mitigatedSource,
    resolvedSource: inc.resolvedSource,
    alerted: inc.alerted,
    alertSrc: inc.alertSrc,
    cause: inc.cause,
    dasCaused: inc.dasCaused,
    rootCauseCategory: inc.rootCauseCategory,
    deployTriggered: inc.deployTriggered,
    postmortemUrl: inc.postmortemUrl,
  };
}

function toDate(iso: string | null): Date | null {
  return iso ? new Date(iso) : null;
}

export function formToInsert(form: IncidentForm): Omit<IncidentRow, "id" | "createdAt" | "updatedAt"> {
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
    mitigatedAt: toDate(form.mitigatedAt),
    resolvedAt: toDate(form.resolvedAt),
    impactStartSource: form.impactStartSource,
    detectedSource: form.detectedSource,
    acknowledgedSource: form.acknowledgedSource,
    mitigatedSource: form.mitigatedSource,
    resolvedSource: form.resolvedSource,
    alerted: form.alerted,
    alertSrc: form.alertSrc,
    cause: form.cause,
    dasCaused: form.dasCaused,
    rootCauseCategory: form.rootCauseCategory,
    deployTriggered: form.deployTriggered,
    postmortemUrl: form.postmortemUrl,
  };
}
