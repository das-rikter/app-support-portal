"use client";

import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { getJobMeta } from "@/lib/jobDescriptions";
import type { JobStats } from "@/types/cdxp-job-status";
import { AlertTriangle, FileText } from "lucide-react";

const STATUS_LABEL: Record<number, string> = {
  1: "Created",
  2: "Running",
  3: "Cancelled",
  4: "Failed",
  5: "Pending",
  6: "Ended Unexpectedly",
  7: "Succeeded",
  8: "Stopping",
  9: "Completed",
};

function fmtDuration(sec: number | null): string {
  if (sec === null) return "—";
  if (sec < 60) return `${sec}s`;
  const m = Math.floor(sec / 60);
  if (m < 60) return `${m}m ${sec % 60}s`;
  return `${Math.floor(m / 60)}h ${m % 60}m`;
}

function fmtDateTime(iso: string | null): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
}

function StatusBadge({ code }: { code: number }) {
  const label = STATUS_LABEL[code] ?? "Unknown";
  const [color, bg] =
    code === 7 || code === 9
      ? ["--color-status-success", "--color-status-success-bg"]
      : code === 4 || code === 6
        ? ["--color-status-error", "--color-status-error-bg"]
        : code === 2
          ? ["--color-status-in-progress", "--color-status-in-progress-bg"]
          : code === 3
            ? ["--color-status-suspended", "--color-status-suspended-bg"]
            : ["--color-status-unknown", "--color-status-unknown-bg"];
  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-medium"
      style={{ color: `var(${color})`, background: `var(${bg})` }}
    >
      <span className="h-1.5 w-1.5 rounded-full bg-current" />
      {label}
    </span>
  );
}

interface Props {
  job: JobStats | null;
  onClose: () => void;
}

export function JobDetailDrawer({ job, onClose }: Props) {
  const meta = job ? getJobMeta(job.project) : null;

  return (
    <Dialog open={!!job} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent
        className="fixed right-0 top-0 h-full max-h-screen w-full max-w-2xl rounded-none rounded-l-2xl border-l border-t-0 border-r-0 border-b-0 p-0 gap-0 flex flex-col data-[state=open]:slide-in-from-right data-[state=closed]:slide-out-to-right overflow-hidden"
        style={{ transform: "none", left: "auto", translate: "none" }}
      >
        {/* Header */}
        <div className="flex items-start justify-between px-6 py-4 border-b border-border shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <span
              className={`h-3 w-3 rounded-full shrink-0 mt-0.5 ${job?.health === "green"
                ? "bg-emerald-500"
                : job?.health === "yellow"
                  ? "bg-yellow-400"
                  : "bg-red-500"
                }`}
            />
            <div className="min-w-0">
              <DialogTitle className="text-base font-bold text-foreground leading-tight truncate">
                {job?.project}
              </DialogTitle>
              <p className="text-xs text-muted-foreground mt-0.5 truncate">{job?.folder}</p>
            </div>
          </div>
        </div>

        {/* Scrollable body */}
        <div className="flex-1 overflow-y-auto">
          {job && meta && (
            <div className="px-6 py-5 space-y-6">

              {/* Description */}
              <section>
                <div className="flex items-center gap-2 mb-2">
                  <FileText className="h-3.5 w-3.5 text-muted-foreground" />
                  <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">What this job does</h3>
                </div>
                <p className="text-sm text-foreground leading-relaxed">{meta.description}</p>
                <div className="mt-3 flex flex-wrap gap-4 text-xs text-muted-foreground">
                  {meta.frequency && (
                    <span><span className="font-medium text-foreground">Frequency:</span> {meta.frequency}</span>
                  )}
                  {meta.owner && (
                    <span><span className="font-medium text-foreground">Owner:</span> {meta.owner}</span>
                  )}
                  <span><span className="font-medium text-foreground">Package:</span> {job.package}</span>
                </div>
                {meta.notes && (
                  <div className="mt-3 flex gap-2 rounded-lg border border-amber-500 px-3 py-2.5">
                    <AlertTriangle className="h-4 w-4 text-amber-500 shrink-0 mt-0.5" />
                    <p className="text-xs text-amber-500 dark:text-amber-500">{meta.notes}</p>
                  </div>
                )}
              </section>

              {/* 30-day stats */}
              <section>
                <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-3">30-day Summary</h3>
                <div className="grid grid-cols-4 gap-3">
                  {[
                    { label: "Total Runs", value: job.thirtyDayTotal },
                    {
                      label: "Success Rate",
                      value: `${job.successRate}%`,
                      color:
                        job.successRate >= 90
                          ? "text-emerald-600 dark:text-emerald-400"
                          : job.successRate >= 70
                            ? "text-yellow-600 dark:text-yellow-400"
                            : "text-red-600 dark:text-red-400",
                    },
                    { label: "Avg Duration", value: fmtDuration(job.avgDurationSeconds) },
                    { label: "Max Duration", value: fmtDuration(job.maxDurationSeconds) },
                  ].map((stat) => (
                    <div key={stat.label} className="rounded-lg border border-border bg-muted/40 px-3 py-2.5 text-center">
                      <p className="text-[10px] text-muted-foreground mb-1">{stat.label}</p>
                      <p className={`text-sm font-bold tabular-nums ${stat.color ?? "text-foreground"}`}>{stat.value}</p>
                    </div>
                  ))}
                </div>
              </section>

              {/* Last error — only when last run failed */}
              {job.lastRunErrors.length > 0 && (
                <section>
                  <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2">Last Error</h3>
                  <div className="rounded-lg border border-red-300 dark:border-red-800/50 px-4 py-3 space-y-2">
                    {job.lastRunErrors.map((err, i) => (
                      <p key={i} className="text-xs text-red-900 dark:text-red-300 wrap-break-word font-mono leading-relaxed">
                        {err.message}
                      </p>
                    ))}
                  </div>
                </section>
              )}

              {/* Recent runs */}
              <section>
                <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-3">
                  Recent Runs ({job.recentExecutions.length})
                </h3>
                {job.recentExecutions.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No completed runs in the last 30 days.</p>
                ) : (
                  <div className="rounded-lg border border-border overflow-hidden">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="border-b border-border bg-muted/50">
                          <th className="px-3 py-2 text-left font-medium text-muted-foreground">Started</th>
                          <th className="px-3 py-2 text-left font-medium text-muted-foreground">Ended</th>
                          <th className="px-3 py-2 text-left font-medium text-muted-foreground">Duration</th>
                          <th className="px-3 py-2 text-left font-medium text-muted-foreground">Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {job.recentExecutions.map((exec, i) => (
                          <tr key={exec.execution_id} className={`border-b border-border last:border-0 ${i % 2 === 1 ? "bg-muted/20" : ""}`}>
                            <td className="px-3 py-2 text-muted-foreground whitespace-nowrap">{fmtDateTime(exec.start_time)}</td>
                            <td className="px-3 py-2 text-muted-foreground whitespace-nowrap">{fmtDateTime(exec.end_time)}</td>
                            <td className="px-3 py-2 tabular-nums text-muted-foreground">{fmtDuration(exec.duration_seconds)}</td>
                            <td className="px-3 py-2"><StatusBadge code={exec.status} /></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>

            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
