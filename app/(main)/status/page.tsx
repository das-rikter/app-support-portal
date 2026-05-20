"use client";

import { useMemo } from "react";
import { servicesByCategory } from "@/lib/status-data";
import { actionBtnCls } from "@/lib/styles";
import StatusHeader from "@/components/status/StatusHeader";
import ServiceCard from "@/components/status/ServiceCard";
import { useVendorStatus } from "@/hooks/useVendorStatus";
import { RefreshCw } from "lucide-react";
import type { Service } from "@/types/status";
import type { VendorStatusResult } from "@/types/statuspage-api";

function CategorySection({
    title,
    services,
    getLiveData,
}: {
    title: string;
    services: Service[];
    getLiveData: (id: string) => VendorStatusResult | undefined;
}) {
    return (
        <div className="border border-border rounded-2xl bg-card shadow-xs overflow-hidden">
            <div className="px-5 py-3 border-b border-border">
                <h2 className="text-sm font-bold text-foreground">{title}</h2>
            </div>
            <div className="p-4 bg-muted dark:bg-secondary/20">
                <div className="grid gap-3 sm:grid-cols-2">
                    {services.map((service) => (
                        <ServiceCard key={service.id} service={service} liveData={getLiveData(service.id)} />
                    ))}
                </div>
            </div>
        </div>
    );
}

export default function StatusPage() {
    const { data: liveData, isLoading, isError, dataUpdatedAt, refetch } = useVendorStatus();

    const liveDataMap = useMemo(
        () => new Map(liveData?.map((d) => [d.serviceId, d]) ?? []),
        [liveData]
    );

    const lastUpdated = dataUpdatedAt > 0
        ? new Date(dataUpdatedAt).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", hour12: true })
        : null;

    return (
        <div className="space-y-4 pt-6 pb-10">

            <div className="border border-border rounded-2xl bg-card shadow-xs overflow-hidden">
                <div className="flex items-center justify-between px-5 py-3 border-b border-border">
                    <div>
                        <h2 className="text-sm font-bold text-foreground">Platform Status</h2>
                        <p className="text-xs text-muted-foreground mt-0.5">
                            Monitor the status of third-party platforms your team depends on.
                        </p>
                    </div>
                    <div className="flex items-center gap-2">
                        {lastUpdated && (
                            <span className="text-xs text-muted-foreground hidden sm:block">
                                Updated {lastUpdated} · Auto-refreshes every 5 min
                            </span>
                        )}
                        <button onClick={() => refetch()} disabled={isLoading} className={actionBtnCls}>
                            <RefreshCw className={`h-3 w-3 ${isLoading ? "animate-spin" : ""}`} />
                            {isLoading ? "Refreshing..." : "Refresh"}
                        </button>
                    </div>
                </div>
                <div className="px-5 py-5">
                    <StatusHeader />
                </div>
            </div>

            {isError && (
                <div className="rounded-2xl border border-destructive/30 bg-destructive/10 px-5 py-4 text-sm text-destructive">
                    Unable to fetch live vendor statuses. Showing last known data.
                </div>
            )}

            <CategorySection
                title="Infrastructure & Communications"
                services={servicesByCategory.infrastructure}
                getLiveData={(id) => liveDataMap.get(id)}
            />

            <CategorySection
                title="Advertising Platforms"
                services={servicesByCategory.advertising}
                getLiveData={(id) => liveDataMap.get(id)}
            />

            <p className="text-center text-xs text-muted-foreground">
                Infrastructure status sourced from official vendor APIs. Ad platform statuses are manually maintained.
            </p>
        </div>
    );
}
