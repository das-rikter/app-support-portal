"use client";

import { FilterBar } from "@/components/incident/FilterBar";
import { QuickStats } from "@/components/incident/QuickStats";
import { VIEW_IDS, ViewTabs } from "@/components/incident/ViewTabs";
import { OverviewView } from "@/components/incident/views/OverviewView";
import { ProcessView } from "@/components/incident/views/ProcessView";
import { ProductsView } from "@/components/incident/views/ProductsView";
import { PageHeader } from "@/components/shared/PageHeader";
import { Card, CardContent } from "@/components/ui/card";
import { useIncidentRange } from "@/hooks/useIncidentRange";
import { useIncidents } from "@/hooks/useIncidents";
import { useIncidentStore } from "@/store/useIncidentStore";
import type { Incident, IncidentView } from "@/types/incident";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect } from "react";

// useSearchParams (for ?view= and the range) must sit inside <Suspense> in Next.js.
export default function IncidentTrackingPage() {
  return (
    <Suspense fallback={null}>
      <IncidentTracking />
    </Suspense>
  );
}

function IncidentTracking() {
  const activeView = useIncidentStore((s) => s.activeView);
  const setView = useIncidentStore((s) => s.setView);
  const setIncidents = useIncidentStore((s) => s.setIncidents);
  const setFilters = useIncidentStore((s) => s.setFilters);
  const viewParam = useSearchParams().get("view");
  const rangeState = useIncidentRange();

  // Open the tab named in the URL (bookmarks, reloads, back/forward).
  // Unknown or retired tabs (e.g. ?view=reporting) fall back to Overview.
  useEffect(() => {
    const view = (viewParam ?? "overview") as IncidentView;
    setView(VIEW_IDS.includes(view) ? view : "overview");
  }, [viewParam, setView]);

  // Copy the URL's range and no-impact toggle into the store, which filters
  // every tab. While a custom range is invalid, the last valid one stays.
  const { range, includeNoImpact } = rangeState;
  useEffect(() => {
    if (range) setFilters({ range, includeNoImpact });
  }, [range, includeNoImpact, setFilters]);

  const { data: incidents, isLoading, error } = useIncidents();

  useEffect(() => {
    if (incidents) {
      setIncidents(incidents as Incident[]);
    }
  }, [incidents, setIncidents]);

  const hasData = (incidents?.length ?? 0) > 0;

  return (
    <div className="space-y-6 pt-6">
      <PageHeader
        title="Incident Tracking"
        description="View and analyze incident history across all products."
      />
      <Card>
        <CardContent>
          <FilterBar rangeState={rangeState} />
          <ViewTabs />

          {isLoading ? (
            <div className="flex items-center justify-center py-16 text-muted-foreground text-sm">
              Loading incidents…
            </div>
          ) : error ? (
            <div className="border border-destructive/30 bg-destructive/10 rounded-2xl p-8 mt-6 text-center">
              <p className="text-sm text-destructive font-medium">
                {error instanceof Error ? error.message : "Failed to load incidents"}
              </p>
            </div>
          ) : !hasData ? (
            <div className="border border-dashed border-border bg-card rounded-2xl p-12 mt-6 text-center">
              <h2 className="text-xl font-semibold text-foreground">No incidents yet.</h2>
              <p className="mt-2 text-sm text-muted-foreground">No incidents have been recorded yet.</p>
            </div>
          ) : (
            <>
              <QuickStats />
              <div className="py-4">
                {activeView === "overview" && <OverviewView />}
                {activeView === "products" && <ProductsView />}
                {activeView === "process" && <ProcessView />}
              </div>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
