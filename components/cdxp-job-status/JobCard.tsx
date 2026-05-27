import type { DaySparkDot, JobStats } from "@/types/cdxp-job-status";

const STATUS_LABELS: Record<number, string> = {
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

function fmtDuration(seconds: number | null): string {
  if (seconds === null) return "—";
  if (seconds < 60) return `${seconds}s`;
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  if (m < 60) return `${m}m ${s}s`;
  const h = Math.floor(m / 60);
  return `${h}h ${m % 60}m`;
}

function fmtTime(iso: string | null): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
}

function HealthDot({ health }: { health: "green" | "yellow" | "red" }) {
  const colors = {
    green: "bg-emerald-500",
    yellow: "bg-yellow-400",
    red: "bg-red-500",
  };
  return (
    <span className={`inline-block h-2.5 w-2.5 rounded-full ${colors[health]} shrink-0`} />
  );
}

function Sparkline({ dots }: { dots: DaySparkDot[] }) {
  return (
    <div className="flex items-center gap-1" title="7-day run history (oldest → newest)">
      {dots.map((dot) => {
        const bg =
          dot.status === "success"
            ? "bg-emerald-500"
            : dot.status === "failed"
              ? "bg-red-500"
              : "bg-muted-foreground/20";
        return (
          <span
            key={dot.date}
            title={`${dot.date}: ${dot.status}`}
            className={`inline-block h-3 w-3 rounded-sm ${bg}`}
          />
        );
      })}
    </div>
  );
}

interface Props {
  job: JobStats;
  onSelect: (job: JobStats) => void;
}

export function JobCard({ job, onSelect }: Props) {
  const borderColor =
    job.health === "red"
      ? "border-red-400/60"
      : job.health === "yellow"
        ? "border-yellow-400/60"
        : "border-border";

  const lastStatus = job.lastExecution ? STATUS_LABELS[job.lastExecution.status] ?? "Unknown" : "No runs";

  return (
    <div
      className={`rounded-xl border ${borderColor} bg-card shadow-xs overflow-hidden cursor-pointer hover:shadow-md transition-shadow group`}
      onClick={() => onSelect(job)}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => e.key === "Enter" && onSelect(job)}
      aria-label={`View details for ${job.project}`}
    >
      <div className="flex items-center gap-2.5 px-4 py-3 border-b border-border bg-muted/30 group-hover:bg-muted/50 transition-colors">
        <HealthDot health={job.health} />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-foreground truncate">{job.project}</p>
          <p className="text-xs text-muted-foreground truncate">{job.folder}</p>
        </div>
        {job.isCurrentlyRunning && (
          <span
            className="inline-flex items-center gap-1 text-xs font-medium rounded-full px-2 py-0.5 shrink-0"
            style={{ color: "var(--color-status-in-progress)", background: "var(--color-status-in-progress-bg)" }}
          >
            <span className="h-1.5 w-1.5 rounded-full bg-current" />
            Running
          </span>
        )}
        <span className="text-[10px] text-muted-foreground/50 group-hover:text-muted-foreground transition-colors shrink-0">
          Details →
        </span>
      </div>

      <div className="px-4 py-3 space-y-3">
        {/* Last run row */}
        <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs">
          <span className="text-muted-foreground">Last run</span>
          <span className="text-foreground font-medium">{fmtTime(job.lastExecution?.start_time ?? null)}</span>
          <span className="text-muted-foreground">Status</span>
          <span
            className="font-medium"
            style={{
              color:
                lastStatus === "Succeeded" || lastStatus === "Completed"
                  ? "var(--color-status-success)"
                  : lastStatus === "Running"
                    ? "var(--color-status-in-progress)"
                    : lastStatus === "Cancelled"
                      ? "var(--color-status-suspended)"
                      : lastStatus === "No runs"
                        ? "var(--color-status-unknown)"
                        : "var(--color-status-error)",
            }}
          >
            {lastStatus}
          </span>
          <span className="text-muted-foreground">Duration</span>
          <span className="text-foreground">{fmtDuration(job.lastExecution?.duration_seconds ?? null)}</span>
        </div>

        {/* 7-day sparkline */}
        <div className="flex items-center justify-between">
          <span className="text-xs text-muted-foreground">7-day history</span>
          <Sparkline dots={job.sevenDayDots} />
        </div>

        {/* 30-day stats */}
        <div className="grid grid-cols-3 gap-2 text-center">
          <div className="rounded-md bg-muted/50 px-2 py-1.5">
            <p className="text-xs text-muted-foreground">Runs</p>
            <p className="text-sm font-semibold tabular-nums">{job.thirtyDayTotal}</p>
          </div>
          <div className="rounded-md bg-muted/50 px-2 py-1.5">
            <p className="text-xs text-muted-foreground">Success %</p>
            <p
              className={`text-sm font-semibold tabular-nums ${job.successRate >= 90
                ? "text-emerald-600 dark:text-emerald-400"
                : job.successRate >= 70
                  ? "text-yellow-600 dark:text-yellow-400"
                  : "text-red-600 dark:text-red-400"
                }`}
            >
              {job.successRate}%
            </p>
          </div>
          <div className="rounded-md bg-muted/50 px-2 py-1.5">
            <p className="text-xs text-muted-foreground">Avg Time</p>
            <p className="text-sm font-semibold tabular-nums">{fmtDuration(job.avgDurationSeconds)}</p>
          </div>
        </div>

        {/* Error message if last run failed */}
        {job.lastRunErrors.length > 0 && (
          <div className="rounded-md px-3 py-2">
            <p className="text-xs font-medium text-red-900 dark:text-red-400 mb-1">Last error</p>
            <p className="text-xs text-red-900 dark:text-red-300 wrap-break-word line-clamp-3">
              {job.lastRunErrors[0].message}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
