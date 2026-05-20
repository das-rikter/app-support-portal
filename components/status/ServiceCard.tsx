import StatusBadge from "@/components/status/StatusBadge";
import { Service } from "@/types/status";
import { VendorStatusResult } from "@/types/statuspage-api";
import { AlertCircle, Clock, ExternalLink, Wrench } from "lucide-react";

type ServiceCardProps = {
    service: Service;
    liveData?: VendorStatusResult;
};

function formatTime(isoString: string): string {
    return new Date(isoString).toLocaleString("en-US", {
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
        hour12: true,
    });
}

export default function ServiceCard({ service, liveData }: ServiceCardProps) {
    const currentStatus = liveData?.currentStatus ?? service.currentStatus;
    const lastChecked = liveData?.lastChecked ?? service.lastChecked;
    const hasIncident = (liveData?.activeIncidents?.length ?? 0) > 0;
    const hasMaintenance = (liveData?.scheduledMaintenances?.length ?? 0) > 0;
    const latestIncident = liveData?.activeIncidents?.[0];
    const nextMaintenance = liveData?.scheduledMaintenances?.[0];

    return (
        <div className="rounded-xl border border-border bg-card p-4 shadow-sm transition-shadow hover:shadow-md">

            <div className="flex items-start justify-between gap-4">
                <h3 className="text-base font-semibold text-foreground">{service.name}</h3>
                <StatusBadge status={currentStatus} size="sm" />
            </div>

            <p className="mt-1.5 text-sm text-muted-foreground">{service.description}</p>

            {hasIncident && latestIncident && (
                <div
                    className="mt-3 rounded-lg border p-3"
                    style={{ background: "var(--color-status-suspended-bg)", borderColor: "var(--color-bdr-alert-warning)" }}
                >
                    <div className="flex items-start gap-2">
                        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" style={{ color: "var(--color-status-suspended)" }} />
                        <div className="flex-1 min-w-0">
                            <p className="text-sm font-medium" style={{ color: "var(--color-status-suspended)" }}>
                                {latestIncident.name}
                            </p>
                            <p className="mt-1 text-xs line-clamp-2" style={{ color: "var(--color-status-suspended)" }}>
                                {latestIncident.latestUpdate}
                            </p>
                            {latestIncident.affectedComponents.length > 0 && (
                                <p className="mt-1 text-xs" style={{ color: "var(--color-status-suspended)" }}>
                                    Affected: {latestIncident.affectedComponents.slice(0, 3).join(", ")}
                                    {latestIncident.affectedComponents.length > 3 && " and more"}
                                </p>
                            )}
                            <a
                                href={latestIncident.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="mt-1.5 inline-flex items-center gap-1 text-xs font-medium hover:opacity-80"
                                style={{ color: "var(--color-status-suspended)" }}
                            >
                                View full incident <ExternalLink className="h-3 w-3" />
                            </a>
                        </div>
                    </div>
                </div>
            )}

            {!hasIncident && hasMaintenance && nextMaintenance && (
                <div
                    className="mt-3 rounded-lg border p-3"
                    style={{ background: "var(--color-status-in-progress-bg)", borderColor: "var(--color-status-in-progress)" }}
                >
                    <div className="flex items-start gap-2">
                        <Wrench className="mt-0.5 h-4 w-4 shrink-0" style={{ color: "var(--color-status-in-progress)" }} />
                        <div className="flex-1 min-w-0">
                            <p className="text-sm font-medium" style={{ color: "var(--color-status-in-progress)" }}>
                                {nextMaintenance.name}
                            </p>
                            <p className="mt-0.5 text-xs" style={{ color: "var(--color-status-in-progress)" }}>
                                Scheduled: {formatTime(nextMaintenance.scheduledFor)}
                            </p>
                        </div>
                    </div>
                </div>
            )}

            {service.statusMessage && !hasIncident && (
                <p
                    className="mt-2 rounded-lg px-3 py-2 text-sm"
                    style={{ background: "var(--color-status-warning-bg)", color: "var(--color-status-warning)" }}
                >
                    {service.statusMessage}
                </p>
            )}

            <div className="mt-4 flex items-center justify-between">
                <span className="flex items-center gap-1 text-xs text-muted-foreground">
                    <Clock className="h-3 w-3" />
                    {liveData ? "Live · " : ""}
                    {formatTime(lastChecked)}
                </span>
                <a
                    href={service.statusPageUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground transition-colors"
                >
                    View status page
                    <ExternalLink className="h-3 w-3" />
                </a>
            </div>
        </div>
    );
}
