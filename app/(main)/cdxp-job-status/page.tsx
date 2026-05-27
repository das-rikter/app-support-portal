"use client";

import { RefreshCw, ServerCog } from "lucide-react";
import { useCdxpJobStatus } from "@/hooks/useCdxpJobStatus";
import { actionBtnCls } from "@/lib/styles";
import { SummaryBar } from "@/components/cdxp-job-status/SummaryBar";
import { RunningJobsPanel } from "@/components/cdxp-job-status/RunningJobsPanel";
import { JobCard } from "@/components/cdxp-job-status/JobCard";
import { RecentFailuresTable } from "@/components/cdxp-job-status/RecentFailuresTable";

export default function CdxpJobStatusPage() {
  const { data, isLoading, isError, error, dataUpdatedAt, refetch } = useCdxpJobStatus();

  const lastUpdated = dataUpdatedAt > 0
    ? new Date(dataUpdatedAt).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", hour12: true })
    : null;

  return (
    <div className="space-y-5 pt-6 pb-10">
      {/* Page header */}
      <div className="rounded-2xl border border-border bg-card shadow-xs overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3 border-b border-border">
          <div className="flex items-center gap-2.5">
            <ServerCog className="h-4 w-4 text-muted-foreground" />
            <div>
              <h1 className="text-sm font-bold text-foreground">CDXP SSIS Job Status</h1>
              <p className="text-xs text-muted-foreground mt-0.5">
                etl01 / SSISDB — auto-refreshes every 5 min
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {lastUpdated && (
              <span className="text-xs text-muted-foreground hidden sm:block">
                Updated {lastUpdated}
              </span>
            )}
            <button onClick={() => refetch()} disabled={isLoading} className={actionBtnCls}>
              <RefreshCw className={`h-3 w-3 ${isLoading ? "animate-spin" : ""}`} />
              {isLoading ? "Refreshing..." : "Refresh"}
            </button>
          </div>
        </div>

        {/* Generated timestamp */}
        {data && (
          <div className="px-5 py-2 border-b border-border bg-muted/20">
            <p className="text-xs text-muted-foreground">
              Snapshot generated{" "}
              {new Date(data.generatedAt).toLocaleString("en-US", {
                weekday: "short",
                month: "short",
                day: "numeric",
                hour: "numeric",
                minute: "2-digit",
                second: "2-digit",
                hour12: true,
              })}
            </p>
          </div>
        )}

        {/* KPI summary */}
        {data && (
          <div className="px-5 py-4">
            <SummaryBar summary={data.summary} />
          </div>
        )}

        {isLoading && !data && (
          <div className="px-5 py-8 flex items-center justify-center gap-2 text-sm text-muted-foreground">
            <RefreshCw className="h-4 w-4 animate-spin" />
            Connecting to SSISDB…
          </div>
        )}
      </div>

      {isError && (
        <div className="rounded-2xl border border-destructive/30 bg-destructive/10 px-5 py-4 text-sm text-destructive">
          <span className="font-semibold">Connection error: </span>
          {error instanceof Error ? error.message : "Unable to reach SSISDB."}
        </div>
      )}

      {data && (
        <>
          {/* Currently running jobs */}
          <RunningJobsPanel jobs={data.runningJobs} />

          {/* Per-job cards */}
          <div className="rounded-2xl border border-border bg-card shadow-xs overflow-hidden">
            <div className="px-5 py-3 border-b border-border">
              <h2 className="text-sm font-bold text-foreground">Job Status</h2>
              <p className="text-xs text-muted-foreground mt-0.5">
                {data.jobs.length} distinct job{data.jobs.length !== 1 ? "s" : ""} · 30-day window
              </p>
            </div>
            <div className="p-4 bg-muted/20 dark:bg-secondary/10">
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {data.jobs.map((job) => (
                  <JobCard key={job.jobKey} job={job} />
                ))}
              </div>
            </div>
          </div>

          {/* Recent failures table */}
          <RecentFailuresTable failures={data.recentFailures} />

          {/* Footer */}
          <p className="text-center text-xs text-muted-foreground">
            Static snapshot — data reflects the moment the page loaded. Click Refresh to re-query.
          </p>
        </>
      )}
    </div>
  );
}
