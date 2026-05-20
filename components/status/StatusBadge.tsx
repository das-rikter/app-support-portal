import { StatusValue } from "@/types/status";

type StatusBadgeProps = {
    status: StatusValue;
    size?: "sm" | "md";
};

const statusConfig: Record<StatusValue, { label: string; color: string; bg: string }> = {
    operational:    { label: "Operational",          color: "--color-status-success",     bg: "--color-status-success-bg" },
    degraded:       { label: "Degraded Performance", color: "--color-status-warning",     bg: "--color-status-warning-bg" },
    partial_outage: { label: "Partial Outage",       color: "--color-status-suspended",   bg: "--color-status-suspended-bg" },
    major_outage:   { label: "Major Outage",         color: "--color-status-error",       bg: "--color-status-error-bg" },
    maintenance:    { label: "Under Maintenance",    color: "--color-status-in-progress", bg: "--color-status-in-progress-bg" },
    unknown:        { label: "Unknown",              color: "--color-status-unknown",     bg: "--color-status-unknown-bg" },
};

export default function StatusBadge({ status, size = "md" }: StatusBadgeProps) {
    const config = statusConfig[status];
    const sizeClasses = size === "sm" ? "px-2 py-0.5 text-xs" : "px-2.5 py-1 text-sm";

    return (
        <span
            className={`inline-flex items-center gap-1.5 rounded-full font-medium ${sizeClasses}`}
            style={{ color: `var(${config.color})`, background: `var(${config.bg})` }}
        >
            <span className="h-1.5 w-1.5 rounded-full bg-current" />
            {config.label}
        </span>
    );
}
