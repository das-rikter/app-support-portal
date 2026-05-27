import type { CdxpSummary } from "@/types/cdxp-job-status";

interface Props {
  summary: CdxpSummary;
}

export function SummaryBar({ summary }: Props) {
  const tiles = [
    {
      label: "Currently Running",
      value: summary.runningCount,
      sub: summary.runningJobNames.length > 0
        ? summary.runningJobNames.join(", ")
        : "No jobs running",
      color: summary.runningCount > 0 ? "text-blue-500 dark:text-blue-400" : "text-muted-foreground",
    },
    {
      label: "Failed (last 24h)",
      value: summary.failedLast24h,
      sub: summary.failedLast24h === 0 ? "All clear" : "Needs attention",
      color: summary.failedLast24h > 0 ? "text-red-500 dark:text-red-400" : "text-emerald-600 dark:text-emerald-400",
    },
    {
      label: "7-day Success Rate",
      value: `${summary.sevenDaySuccessRate}%`,
      sub: summary.sevenDaySuccessRate >= 90 ? "Healthy" : summary.sevenDaySuccessRate >= 70 ? "Degraded" : "Critical",
      color: summary.sevenDaySuccessRate >= 90
        ? "text-emerald-600 dark:text-emerald-400"
        : summary.sevenDaySuccessRate >= 70
        ? "text-yellow-600 dark:text-yellow-400"
        : "text-red-500 dark:text-red-400",
    },
    {
      label: "Persistent Failures",
      value: summary.persistentFailureCount,
      sub: summary.persistentFailureCount === 0 ? "No persistent issues" : `${summary.persistentFailureCount} job${summary.persistentFailureCount !== 1 ? "s" : ""} critical`,
      color: summary.persistentFailureCount > 0 ? "text-red-500 dark:text-red-400" : "text-muted-foreground",
    },
  ];

  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
      {tiles.map((tile) => (
        <div
          key={tile.label}
          className="rounded-xl border border-border bg-card px-5 py-4 shadow-xs"
        >
          <p className="text-xs text-muted-foreground font-medium mb-1">{tile.label}</p>
          <p className={`text-2xl font-bold tabular-nums ${tile.color}`}>{tile.value}</p>
          <p className="text-xs text-muted-foreground mt-1 truncate">{tile.sub}</p>
        </div>
      ))}
    </div>
  );
}
