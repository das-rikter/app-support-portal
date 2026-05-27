import { Clock, AlertTriangle } from "lucide-react";
import type { RunningJob } from "@/types/cdxp-job-status";

function fmtDuration(seconds: number): string {
  if (seconds < 60) return `${seconds}s`;
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  if (m < 60) return `${m}m ${s}s`;
  const h = Math.floor(m / 60);
  return `${h}h ${m % 60}m`;
}

interface Props {
  jobs: RunningJob[];
}

export function RunningJobsPanel({ jobs }: Props) {
  return (
    <div className="rounded-2xl border border-border bg-card shadow-xs overflow-hidden">
      <div className="px-5 py-3 border-b border-border flex items-center gap-2">
        <span className="relative flex h-2.5 w-2.5">
          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-blue-400 opacity-75" />
          <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-blue-500" />
        </span>
        <h2 className="text-sm font-bold text-foreground">Currently Running</h2>
      </div>
      <div className="px-5 py-4">
        {jobs.length === 0 ? (
          <p className="text-sm text-muted-foreground">No jobs currently running.</p>
        ) : (
          <div className="space-y-3">
            {jobs.map((job) => (
              <div
                key={job.execution_id}
                className={`flex items-center justify-between rounded-lg px-4 py-3 border ${
                  job.possiblyHanging
                    ? "border-yellow-400/50 bg-yellow-50 dark:bg-yellow-900/10"
                    : "border-border bg-muted/40"
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  {job.possiblyHanging ? (
                    <AlertTriangle className="h-4 w-4 text-yellow-500 shrink-0" />
                  ) : (
                    <Clock className="h-4 w-4 text-blue-500 shrink-0" />
                  )}
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-foreground truncate">{job.project}</p>
                    <p className="text-xs text-muted-foreground">{job.folder}</p>
                  </div>
                </div>
                <div className="text-right shrink-0 ml-4">
                  <p className="text-sm font-semibold tabular-nums text-foreground">
                    {fmtDuration(job.elapsedSeconds)}
                  </p>
                  {job.avgDurationSeconds && (
                    <p className="text-xs text-muted-foreground">
                      avg {fmtDuration(job.avgDurationSeconds)}
                      {job.possiblyHanging && (
                        <span className="ml-1 text-yellow-600 dark:text-yellow-400 font-medium">⚠ slow</span>
                      )}
                    </p>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
