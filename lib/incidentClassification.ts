// Classification values for incidents (plan rev 2, section 2). Stored as plain
// text in the database and validated by Zod, so adding a value here needs no migration.

/** Who the affected service serves. Always filled, even when nobody was affected. */
export const AUDIENCES = [
  { value: "internal", label: "Internal" },
  { value: "external", label: "External" },
  { value: "both", label: "Both" },
] as const;

/** Whether users actually felt it. "none" incidents are still incidents and count in metrics. */
export const IMPACT_LEVELS = [
  { value: "none", label: "None" },
  { value: "degraded", label: "Degraded" },
  { value: "outage", label: "Outage" },
] as const;

/** How the team first learned of the incident. */
export const DETECTION_METHODS = [
  { value: "datadog", label: "Datadog" },
  { value: "betterstack", label: "Better Stack" },
  { value: "internal_tooling", label: "Internal tooling" }, // an engineer's own monitoring outside Datadog/Better Stack
  { value: "internal_team_member", label: "Internal team member" },
  { value: "client_report", label: "Client report" },
  { value: "partner_report", label: "Partner report" },
  // Placeholder for incidents created from a Better Stack status report, which
  // can't say how the team first learned of it. An Admin picks the real one.
  { value: "unknown", label: "Unknown (needs triage)" },
] as const;

export type Audience = (typeof AUDIENCES)[number]["value"];
export type ImpactLevel = (typeof IMPACT_LEVELS)[number]["value"];
export type DetectionMethod = (typeof DETECTION_METHODS)[number]["value"];

// Value lists in the [first, ...rest] shape z.enum() accepts.
type NonEmpty<T> = [T, ...T[]];
export const AUDIENCE_VALUES = AUDIENCES.map((a) => a.value) as NonEmpty<Audience>;
export const IMPACT_LEVEL_VALUES = IMPACT_LEVELS.map((i) => i.value) as NonEmpty<ImpactLevel>;
export const DETECTION_METHOD_VALUES = DETECTION_METHODS.map((d) => d.value) as NonEmpty<DetectionMethod>;

// "Alerted" is no longer stored. An incident counts as alerted when a monitoring
// system (not a person) detected it first.
const ALERTING_METHODS: readonly string[] = ["datadog", "betterstack", "internal_tooling"];

export function isAlerted(detectionMethod: string): boolean {
  return ALERTING_METHODS.includes(detectionMethod);
}

export function audienceLabel(value: string): string {
  return AUDIENCES.find((a) => a.value === value)?.label ?? value;
}
export function impactLevelLabel(value: string): string {
  return IMPACT_LEVELS.find((i) => i.value === value)?.label ?? value;
}
export function detectionMethodLabel(value: string): string {
  return DETECTION_METHODS.find((d) => d.value === value)?.label ?? value;
}
