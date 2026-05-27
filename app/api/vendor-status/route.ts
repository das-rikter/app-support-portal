import { NextResponse } from "next/server";
import { services } from "@/lib/status-data";
import { XMLParser } from "fast-xml-parser";
import { fetchGoogleMcStatus } from "@/lib/googleStatusParser";
import type { VendorStatusResult, StatuspageIndicator } from "@/types/statuspage-api";
import type { StatusValue } from "@/types/status";
import { z } from "zod";

const xmlParser = new XMLParser({ ignoreAttributes: false });

const FETCH_TIMEOUT_MS = 8_000;

// --- Zod schema for Statuspage JSON API ---

const ComponentSchema = z.object({
    id: z.string(),
    name: z.string(),
    status: z.string(),
    updated_at: z.string().optional().default(""),
    group: z.boolean().optional().default(false),
    group_id: z.string().nullable().optional().default(null),
});

const IncidentUpdateSchema = z.object({
    id: z.string(),
    status: z.string(),
    body: z.string(),
    created_at: z.string(),
});

const IncidentSchema = z.object({
    id: z.string(),
    name: z.string(),
    status: z.string(),
    impact: z.string().catch("none"),
    shortlink: z.string().catch(""),
    created_at: z.string(),
    updated_at: z.string(),
    incident_updates: z.array(IncidentUpdateSchema).catch([]),
    components: z.array(ComponentSchema).catch([]),
});

const MaintenanceSchema = z.object({
    id: z.string(),
    name: z.string(),
    status: z.string(),
    impact: z.string().catch("none"),
    shortlink: z.string().catch(""),
    created_at: z.string(),
    updated_at: z.string(),
    scheduled_for: z.string().optional().default(""),
    scheduled_until: z.string().optional().default(""),
    incident_updates: z.array(IncidentUpdateSchema).catch([]),
    components: z.array(ComponentSchema).catch([]),
});

const StatuspageSummarySchema = z.object({
    status: z.object({
        indicator: z.enum(["none", "minor", "major", "critical"]).catch("none"),
        description: z.string().catch(""),
    }),
    components: z.array(ComponentSchema).catch([]),
    incidents: z.array(IncidentSchema).catch([]),
    scheduled_maintenances: z.array(MaintenanceSchema).catch([]),
});

type ParsedSummary = z.infer<typeof StatuspageSummarySchema>;

// --- Helpers ---

function mapIndicator(indicator: StatuspageIndicator): StatusValue {
    switch (indicator) {
        case "none": return "operational";
        case "minor": return "degraded";
        case "major": return "partial_outage";
        case "critical": return "major_outage";
        default: return "unknown";
    }
}

function isRssFeed(url: string): boolean {
    return url.endsWith(".rss") || url.includes("azurestatuscdn");
}

// --- RSS/XML handler (Azure + AWS) ---

async function fetchRssFeed(url: string): Promise<{ title: string; description: string; pubDate: string }[]> {
    try {
        const res = await fetch(url, {
            signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
            next: { revalidate: 300 },
        });
        if (!res.ok) return [];
        const xml = await res.text();
        const parsed = xmlParser.parse(xml);

        const items =
            parsed?.rss?.channel?.item ||
            parsed?.feed?.entry ||
            [];

        const itemArray = Array.isArray(items) ? items : [items];

        return itemArray.map((item: Record<string, unknown>) => ({
            title: String(item.title ?? "Unknown incident"),
            description: Array.isArray(item.description)
                ? String(item.description[1] ?? item.description[0] ?? "")
                : String(item.description ?? item.summary ?? item.content ?? ""),
            pubDate: String(item.pubDate ?? item.updated ?? item.published ?? new Date().toISOString()),
        }));
    } catch {
        return [];
    }
}

async function fetchRssVendorStatus(
    serviceId: string,
    feedUrls: string[]
): Promise<VendorStatusResult> {
    try {
        const allFeedItems = await Promise.all(feedUrls.map(fetchRssFeed));
        const allItems = allFeedItems.flat();

        const cutoff = Date.now() - 24 * 60 * 60 * 1000;
        const recentItems = allItems.filter((item) => {
            const pubTime = new Date(item.pubDate).getTime();
            return pubTime > cutoff;
        });

        const hasIncidents = recentItems.length > 0;
        const currentStatus: StatusValue = hasIncidents ? "degraded" : "operational";

        return {
            serviceId,
            currentStatus,
            activeIncidents: recentItems.map((item) => ({
                name: item.title,
                impact: "minor",
                latestUpdate: item.description.replace(/<[^>]*>/g, "").slice(0, 300),
                updatedAt: item.pubDate,
                url: "",
                affectedComponents: [],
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
            error: error instanceof Error ? error.message : "Failed to fetch RSS",
        };
    }
}

// --- JSON/Statuspage handler ---

async function fetchJsonVendorStatus(
    serviceId: string,
    apiUrl: string,
    watchComponents?: string[]
): Promise<VendorStatusResult> {
    try {
        const response = await fetch(apiUrl, {
            signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
            next: { revalidate: 300 },
        });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);

        const parsed = StatuspageSummarySchema.safeParse(await response.json());
        if (!parsed.success) throw new Error("Unexpected response shape from status API");
        const data: ParsedSummary = parsed.data;

        const relevantIncidents = data.incidents.filter((incident) => {
            if (!watchComponents || watchComponents.length === 0) return true;
            return incident.components.some((c) =>
                watchComponents.some((keyword) =>
                    c.name.toLowerCase().includes(keyword.toLowerCase())
                )
            );
        });

        const relevantComponents = watchComponents && watchComponents.length > 0
            ? data.components.filter((c) =>
                watchComponents.some((keyword) =>
                    c.name.toLowerCase().includes(keyword.toLowerCase())
                )
            )
            : data.components;

        let currentStatus: StatusValue;
        if (watchComponents && relevantComponents.length > 0) {
            const hasOutage = relevantComponents.some((c) => c.status === "major_outage");
            const hasPartial = relevantComponents.some((c) => c.status === "partial_outage");
            const hasDegraded = relevantComponents.some((c) => c.status === "degraded_performance");
            const hasMaintenance = relevantComponents.some((c) => c.status === "under_maintenance");
            if (hasOutage) currentStatus = "major_outage";
            else if (hasPartial) currentStatus = "partial_outage";
            else if (hasDegraded) currentStatus = "degraded";
            else if (hasMaintenance) currentStatus = "maintenance";
            else currentStatus = "operational";
        } else {
            currentStatus = mapIndicator(data.status.indicator as StatuspageIndicator);
        }

        if (data.scheduled_maintenances.some((m) => m.status === "in_progress")) {
            currentStatus = "maintenance";
        }

        return {
            serviceId,
            currentStatus,
            activeIncidents: relevantIncidents.map((incident) => ({
                name: incident.name,
                impact: incident.impact,
                latestUpdate: incident.incident_updates[0]?.body ?? "No updates available.",
                updatedAt: incident.incident_updates[0]?.created_at ?? incident.updated_at,
                url: incident.shortlink,
                affectedComponents: incident.components.map((c) => c.name),
            })),
            scheduledMaintenances: data.scheduled_maintenances
                .filter((m) => m.status !== "completed")
                .map((m) => ({
                    name: m.name,
                    scheduledFor: m.scheduled_for || m.created_at,
                    url: m.shortlink,
                })),
            lastChecked: new Date().toISOString(),
        };
    } catch (error) {
        return {
            serviceId,
            currentStatus: "unknown",
            activeIncidents: [],
            scheduledMaintenances: [],
            lastChecked: new Date().toISOString(),
            error: error instanceof Error ? error.message : "Failed to fetch",
        };
    }
}

// --- Main GET handler ---

export async function GET() {
    const liveServices = services.filter((s) => s.statusApiUrl || s.rssFeedUrls?.length);

    const results = await Promise.all(
        liveServices.map((s) => {
            if (s.id === "google-merchant-center" || s.id === "google-ads") {
                return fetchGoogleMcStatus(s.id, s.statusApiUrl!, s.statusPageUrl);
            }

            if (s.rssFeedUrls && s.rssFeedUrls.length > 0) {
                return fetchRssVendorStatus(s.id, s.rssFeedUrls);
            }

            const urls = s.statusApiUrl!.split(",").map((u) => u.trim());

            if (urls.some(isRssFeed)) {
                return fetchRssVendorStatus(s.id, urls);
            }

            return fetchJsonVendorStatus(s.id, urls[0], s.watchComponents);
        })
    );

    return NextResponse.json(results);
}
