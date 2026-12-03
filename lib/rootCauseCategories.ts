// Root-cause categories (plan rev 2, section 2).
// Classification rule: the category is the cause the team could ACT on. If a
// vendor event led the team to change settings and that change later caused
// the incident, the category is "change" and the `vendor` field records the vendor.
export const ROOT_CAUSE_CATEGORIES = [
  { value: "change", label: "Change", description: "Code deploys, config changes, IaC/Terraform changes, DNS changes, new requirements we introduced" },
  { value: "credentials_expiration", label: "Credentials & Expiration", description: "Expired secrets, keys, licenses, certificates, passwords" },
  { value: "infrastructure", label: "Infrastructure / Server", description: "Server or host faults not caused by a change or capacity" },
  { value: "capacity", label: "Capacity", description: "Disk, memory, CPU, connection or quota exhaustion (saturation)" },
  { value: "data", label: "Data / Database", description: "Database faults, data pipeline problems" },
  { value: "vendor", label: "Third-party / Vendor", description: "Cloud provider outages, partner and vendor failures outside our control" },
  { value: "unknown", label: "Unknown / Under investigation", description: "Root cause not yet determined" },
] as const;

export type RootCauseCategory = (typeof ROOT_CAUSE_CATEGORIES)[number]["value"];

// Just the values, in a shape z.enum() accepts.
export const ROOT_CAUSE_CATEGORY_VALUES = ROOT_CAUSE_CATEGORIES.map((c) => c.value) as [
  RootCauseCategory,
  ...RootCauseCategory[],
];

export function rootCauseLabel(value: string): string {
  return ROOT_CAUSE_CATEGORIES.find((c) => c.value === value)?.label ?? value;
}
