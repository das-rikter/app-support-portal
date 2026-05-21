import { CheckCircle, AlertTriangle, XCircle, RefreshCw, Wrench } from "lucide-react";
import { getOverallStatus } from "@/lib/status-data";

const overallConfig = {
    operational: {
        label: "All Systems Operational",
        description: "All monitored platforms are reporting normal operation.",
        icon: CheckCircle,
        iconColor: "text-[#16a34a]",
    },
    maintenance: {
        label: "Scheduled Maintenance",
        description: "One or more platforms have scheduled maintenance in progress or upcoming.",
        icon: Wrench,
        iconColor: "text-[#3b82f6]",
    },
    issues: {
        label: "Some Systems Experiencing Issues",
        description: "One or more platforms are reporting degraded performance or partial outages.",
        icon: AlertTriangle,
        iconColor: "text-[#d97706]",
    },
    outage: {
        label: "Major Outage Detected",
        description: "One or more platforms are reporting a major outage. Check individual services below.",
        icon: XCircle,
        iconColor: "text-[#dc2626]",
    },
};

export default function StatusHeader() {
    const overall = getOverallStatus();
    const config = overallConfig[overall];
    const Icon = config.icon;

    const today = new Date().toLocaleString("en-US", {
        weekday: "long",
        month: "long",
        day: "numeric",
        year: "numeric",
        hour: "numeric",
        minute: "2-digit",
        hour12: true,
    });

    return (
        <div className="flex items-start gap-3">
            <Icon className={`h-6 w-6 shrink-0 mt-0.5 ${config.iconColor}`} />
            <div>
                <p className="text-lg font-semibold text-foreground">{config.label}</p>
                <p className="mt-1 text-sm text-muted-foreground">{config.description}</p>
                <p className="mt-2 flex items-center gap-1.5 text-xs text-muted-foreground">
                    <RefreshCw className="h-3 w-3" />
                    Last updated: {today}
                </p>
            </div>
        </div>
    );
}
