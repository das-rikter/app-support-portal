// lib/googleStatusParser.ts

import { VendorStatusResult } from "@/types/statuspage-api";
import { StatusValue } from "@/types/status";

// --- Types matching the real Google MC incidents.json shape ---

type GoogleMcUpdate = {
    created: string;
    when: string;
    text: string;
    status: string;
};

type GoogleMcAffectedProduct = {
    title: string;
    id: string;
};

type GoogleMcIncident = {
    id: string;
    begin: string;
    end: string;
    external_desc: string;
    most_recent_update: GoogleMcUpdate;
    status_impact: string;
    severity: string;
    service_name: string;
    affected_products: GoogleMcAffectedProduct[];
    uri: string;
    updates: GoogleMcUpdate[];
};

// --- Map Google's status_impact to your StatusValue ---

function mapGoogleImpact(impact: string): StatusValue {
    switch (impact) {
        case "SERVICE_OUTAGE": return "major_outage";
        case "SERVICE_DISRUPTION": return "partial_outage";
        case "SERVICE_INFORMATION": return "degraded";
        default: return "operational";
    }
}

// --- Main parser ---

export async function fetchGoogleMcStatus(
    serviceId: string,
    incidentsUrl: string,
    referer: string
): Promise<VendorStatusResult> {
    try {
        const res = await fetch(
            incidentsUrl,  // ← was hardcoded, now a parameter
            {
                next: { revalidate: 300 },
                headers: {
                    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
                    "Accept": "application/json, text/plain, */*",
                    "Accept-Language": "en-US,en;q=0.9",
                    "Referer": referer,  // ← was hardcoded, now a parameter
                },
            }
        );

        if (!res.ok) throw new Error(`HTTP ${res.status}`);

        const incidents: GoogleMcIncident[] = await res.json();

        // Active = most recent update is NOT "AVAILABLE" AND end date is in the future
        const now = Date.now();
        const activeIncidents = incidents.filter((inc) => {
            const isResolved = inc.most_recent_update.status === "AVAILABLE";
            const hasEnded = inc.end ? new Date(inc.end).getTime() < now : false;
            return !isResolved && !hasEnded;
        });

        // Determine overall status from the worst active incident
        const currentStatus: StatusValue = activeIncidents.length === 0
            ? "operational"
            : activeIncidents.reduce<StatusValue>((worst, inc) => {
                const mapped = mapGoogleImpact(inc.status_impact);
                const priority = ["major_outage", "partial_outage", "degraded", "operational"];
                return priority.indexOf(mapped) < priority.indexOf(worst) ? mapped : worst;
            }, "operational");

        return {
            serviceId,
            currentStatus,
            activeIncidents: activeIncidents.map((inc) => ({
                name: inc.external_desc,
                impact: inc.status_impact,
                latestUpdate: inc.most_recent_update.text,
                updatedAt: inc.most_recent_update.when,
                url: `https://merchants.google.com/status/${inc.uri}`,
                affectedComponents: inc.affected_products.map((p) => p.title),
            })),
            scheduledMaintenances: [],
            lastChecked: new Date().toISOString(),
        };

    } catch (error) {
        return {
            serviceId,
            currentStatus: "unknown",
            activeIncidents: [],
            scheduledMaintenances: [],
            lastChecked: new Date().toISOString(),
            error: error instanceof Error ? error.message : "Failed to fetch Google MC status",
        };
    }
}