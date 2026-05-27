import type { RecentFailure } from "@/types/cdxp-job-status";

function fmtDuration(seconds: number | null): string {
  if (seconds === null) return "—";
  if (seconds < 60) return `${seconds}s`;
  const m = Math.floor(seconds / 60);
  if (m < 60) return `${m}m ${seconds % 60}s`;
  return `${Math.floor(m / 60)}h ${m % 60}m`;
}

function fmtTime(iso: string): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
}

interface Props {
  failures: RecentFailure[];
}

export function RecentFailuresTable({ failures }: Props) {
  return (
    <div className="rounded-2xl border border-border bg-card shadow-xs overflow-hidden">
      <div className="px-5 py-3 border-b border-border">
        <h2 className="text-sm font-bold text-foreground">Recent Failures (Last 7 Days)</h2>
        <p className="text-xs text-muted-foreground mt-0.5">{failures.length} failed execution{failures.length !== 1 ? "s" : ""}</p>
      </div>
      {failures.length === 0 ? (
        <div className="px-5 py-6 text-sm text-muted-foreground">No failures in the last 7 days.</div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-border bg-muted/40">
                <th className="px-4 py-2.5 text-left font-medium text-muted-foreground">ID</th>
                <th className="px-4 py-2.5 text-left font-medium text-muted-foreground">Job</th>
                <th className="px-4 py-2.5 text-left font-medium text-muted-foreground">Started</th>
                <th className="px-4 py-2.5 text-left font-medium text-muted-foreground">Duration</th>
                <th className="px-4 py-2.5 text-left font-medium text-muted-foreground">Error</th>
              </tr>
            </thead>
            <tbody>
              {failures.map((f, i) => (
                <tr
                  key={f.execution_id}
                  className={`border-b border-border last:border-0 ${
                    i % 2 === 0 ? "" : "bg-muted/20"
                  }`}
                >
                  <td className="px-4 py-2.5 tabular-nums text-muted-foreground">{f.execution_id}</td>
                  <td className="px-4 py-2.5 font-medium text-foreground whitespace-nowrap">{f.jobName}</td>
                  <td className="px-4 py-2.5 text-muted-foreground whitespace-nowrap">{fmtTime(f.startedAt)}</td>
                  <td className="px-4 py-2.5 tabular-nums text-muted-foreground">{fmtDuration(f.durationSeconds)}</td>
                  <td className="px-4 py-2.5 text-red-600 dark:text-red-400 max-w-xs">
                    <span className="line-clamp-2">{f.errorMessage || "No error message captured"}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
