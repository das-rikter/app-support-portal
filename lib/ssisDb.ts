import type {
  CdxpJobStatusResponse,
  DaySparkDot,
  JobHealth,
  JobStats,
  RecentFailure,
  RunningJob,
  SsisErrorMessage,
  SsisExecution,
} from "@/types/cdxp-job-status";
import * as sql from "mssql";

function getPoolConfig(): sql.config {
  const server = process.env.SSISDB_SERVER;
  const user = process.env.SSISDB_USER;
  const password = process.env.SSISDB_PASSWORD;
  if (!server || !user || !password) {
    throw new Error("SSISDB_SERVER, SSISDB_USER, and SSISDB_PASSWORD environment variables must be set");
  }
  return {
    server,
    database: process.env.SSISDB_DATABASE ?? "SSISDB",
    user,
    password,
    options: {
      trustServerCertificate: true,
      encrypt: true,
    },
    pool: {
      max: 20,
      min: 0,
      idleTimeoutMillis: 30000,
    },
  };
}

declare global {
  var _ssisPool: sql.ConnectionPool | undefined;
}

async function getPool(): Promise<sql.ConnectionPool> {
  if (!global._ssisPool || !global._ssisPool.connected) {
    global._ssisPool = await new sql.ConnectionPool(getPoolConfig()).connect();
  }
  return global._ssisPool;
}

function toDate(val: unknown): Date | null {
  if (!val) return null;
  if (val instanceof Date) return val;
  if (typeof val === "string") {
    // "2026-05-27 11:01:00.4252393 -04:00" → strip fractional seconds, keep offset
    const m = val.match(/^(\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2})(?:\.\d+)? ([+-]\d{2}:\d{2})$/);
    if (m) return new Date(`${m[1].replace(" ", "T")}${m[2]}`);
    // fallback: try to parse as-is
    const d = new Date(val);
    return isNaN(d.getTime()) ? null : d;
  }
  return null;
}

function toIso(val: unknown): string | null {
  const d = toDate(val);
  return d ? d.toISOString() : null;
}

function formatDuration(seconds: number): string {
  if (seconds < 60) return `${seconds}s`;
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  if (m < 60) return `${m}m ${s}s`;
  const h = Math.floor(m / 60);
  const rem = m % 60;
  return `${h}h ${rem}m`;
}

const SUCCESS_STATUSES = new Set([7, 9]);
const FAILED_STATUSES = new Set([4, 6]);
const RUNNING_STATUS = 2;

// Eastern Daylight Time = UTC-4h (used for "today" checks and typical start time)
const EASTERN_OFFSET_MS = -4 * 60 * 60 * 1000;

function easternDateStr(utcIso: string): string {
  return new Date(new Date(utcIso).getTime() + EASTERN_OFFSET_MS).toISOString().slice(0, 10);
}

function easternMinOfDay(utcIso: string): number {
  const d = new Date(new Date(utcIso).getTime() + EASTERN_OFFSET_MS);
  return d.getUTCHours() * 60 + d.getUTCMinutes();
}

function jobKey(row: { folder_name: string; project_name: string; package_name: string }): string {
  return `${row.folder_name}||${row.project_name}||${row.package_name}`;
}

export async function fetchCdxpJobStatus(): Promise<CdxpJobStatusResponse> {
  const pool = await getPool();

  const [execResult, errResult] = await Promise.all([
    pool.request().query<{
      execution_id: number;
      folder_name: string;
      project_name: string;
      package_name: string;
      status: number;
      start_time: unknown;
      end_time: unknown;
      machine_name: string;
      duration_seconds: number | null;
    }>(`
      SELECT
        e.execution_id,
        e.folder_name,
        e.project_name,
        e.package_name,
        e.status,
        e.start_time,
        e.end_time,
        e.machine_name,
        CASE
          WHEN e.end_time IS NOT NULL AND e.start_time IS NOT NULL
            THEN DATEDIFF(SECOND, e.start_time, e.end_time)
          WHEN e.start_time IS NOT NULL AND e.status = 2
            THEN DATEDIFF(SECOND, e.start_time, SYSDATETIMEOFFSET())
          ELSE NULL
        END AS duration_seconds
      FROM catalog.executions e
      WHERE e.start_time >= DATEADD(DAY, -30, SYSDATETIMEOFFSET())
      ORDER BY e.execution_id DESC
    `),
    pool.request().query<{
      execution_id: number;
      message_time: unknown;
      message_type: number;
      message: string;
    }>(`
      SELECT
        om.operation_id AS execution_id,
        om.message_time,
        om.message_type,
        om.message
      FROM catalog.operation_messages om
      JOIN catalog.executions e ON e.execution_id = om.operation_id
      WHERE om.message_type IN (120, 130)
        AND e.start_time >= DATEADD(DAY, -7, SYSDATETIMEOFFSET())
      ORDER BY om.operation_id DESC, om.message_time
    `),
  ]);

  const executions: SsisExecution[] = execResult.recordset.map((r) => ({
    execution_id: r.execution_id,
    folder_name: r.folder_name,
    project_name: r.project_name,
    package_name: r.package_name,
    status: r.status,
    start_time: toIso(r.start_time),
    end_time: toIso(r.end_time),
    machine_name: r.machine_name,
    duration_seconds: r.duration_seconds ?? null,
  }));

  const errorMessages: SsisErrorMessage[] = errResult.recordset.map((r) => ({
    execution_id: r.execution_id,
    message_time: toIso(r.message_time) ?? "",
    message_type: r.message_type,
    message: r.message,
  }));

  return processJobStatus(executions, errorMessages);
}

function processJobStatus(
  executions: SsisExecution[],
  errorMessages: SsisErrorMessage[]
): CdxpJobStatusResponse {
  const now = new Date();
  const generatedAt = now.toISOString();
  const todayEasternStr = easternDateStr(now.toISOString());

  // Index error messages by execution_id
  const errorsByExecId = new Map<number, SsisErrorMessage[]>();
  for (const msg of errorMessages) {
    const arr = errorsByExecId.get(msg.execution_id) ?? [];
    arr.push(msg);
    errorsByExecId.set(msg.execution_id, arr);
  }

  // Group executions by job
  const jobMap = new Map<string, SsisExecution[]>();
  for (const exec of executions) {
    const key = jobKey(exec);
    const arr = jobMap.get(key) ?? [];
    arr.push(exec);
    jobMap.set(key, arr);
  }

  // Build date labels for last 7 days (most recent last)
  const sevenDayLabels: string[] = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date(now);
    d.setDate(d.getDate() - i);
    sevenDayLabels.push(d.toISOString().slice(0, 10));
  }

  const oneDayAgo = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

  const jobs: JobStats[] = [];

  for (const [key, execs] of jobMap.entries()) {
    // Sort descending by execution_id (already is, but ensure)
    execs.sort((a, b) => b.execution_id - a.execution_id);

    const [folder, project, pkg] = key.split("||");
    const lastExec = execs[0];

    // 30-day stats (all execs)
    const finished = execs.filter((e) => e.status !== RUNNING_STATUS);
    const successCount = finished.filter((e) => SUCCESS_STATUSES.has(e.status)).length;
    const failCount = finished.filter((e) => FAILED_STATUSES.has(e.status)).length;
    const totalCount = finished.length;

    const durations = finished
      .map((e) => e.duration_seconds)
      .filter((d): d is number => d !== null && d > 0);
    const avgDuration = durations.length > 0
      ? Math.round(durations.reduce((a, b) => a + b, 0) / durations.length)
      : null;
    const maxDuration = durations.length > 0 ? Math.max(...durations) : null;

    // 7-day stats
    const sevenDayExecs = execs.filter((e) => {
      const t = e.start_time ? new Date(e.start_time) : null;
      return t && t >= sevenDaysAgo;
    });
    const sevenDayFinished = sevenDayExecs.filter((e) => e.status !== RUNNING_STATUS);
    const sevenDayFail = sevenDayFinished.filter((e) => FAILED_STATUSES.has(e.status)).length;

    // Sparkline dots
    const sevenDayDots: DaySparkDot[] = sevenDayLabels.map((date) => {
      const dayExecs = sevenDayExecs.filter((e) => {
        const t = e.start_time ? new Date(e.start_time) : null;
        return t && t.toISOString().slice(0, 10) === date;
      });
      if (dayExecs.length === 0) return { date, status: "none" };
      const hasFail = dayExecs.some((e) => FAILED_STATUSES.has(e.status));
      return { date, status: hasFail ? "failed" : "success" };
    });

    // Currently running
    const isCurrentlyRunning = lastExec.status === RUNNING_STATUS;
    const currentElapsed = isCurrentlyRunning ? lastExec.duration_seconds : null;
    const avgDurationExceeded =
      isCurrentlyRunning &&
      currentElapsed !== null &&
      avgDuration !== null &&
      currentElapsed > avgDuration * 2;

    // Health logic
    const lastRunFailed = FAILED_STATUSES.has(lastExec.status);
    const persistentlyFailing =
      sevenDayFinished.length > 0 && sevenDayFail / sevenDayFinished.length > 0.5;

    let health: JobHealth;
    if (lastRunFailed || persistentlyFailing) {
      health = "red";
    } else if (
      (sevenDayFail >= 1 && sevenDayFail <= 2 && !lastRunFailed) ||
      avgDurationExceeded
    ) {
      health = "yellow";
    } else {
      health = "green";
    }

    // Last run errors
    const lastRunErrors = errorsByExecId.get(lastExec.execution_id) ?? [];

    // Today's most recent execution (Eastern time date)
    const todayExecution = execs.find(
      (e) => e.start_time && easternDateStr(e.start_time) === todayEasternStr
    ) ?? null;

    // Typical start minute of day averaged from historical runs (excluding today)
    const historicalStartMinutes = execs
      .filter((e) => e.start_time && easternDateStr(e.start_time) !== todayEasternStr && e.status !== RUNNING_STATUS)
      .map((e) => easternMinOfDay(e.start_time!));
    const typicalStartMinuteOfDay =
      historicalStartMinutes.length > 0
        ? Math.round(historicalStartMinutes.reduce((a, b) => a + b, 0) / historicalStartMinutes.length)
        : null;

    jobs.push({
      jobKey: key,
      folder,
      project,
      package: pkg,
      health,
      lastExecution: lastExec,
      lastRunErrors,
      sevenDayDots,
      thirtyDayTotal: totalCount,
      thirtyDaySuccess: successCount,
      thirtyDayFail: failCount,
      successRate: totalCount > 0 ? Math.round((successCount / totalCount) * 100) : 100,
      avgDurationSeconds: avgDuration,
      maxDurationSeconds: maxDuration,
      isCurrentlyRunning,
      currentElapsedSeconds: currentElapsed ?? null,
      avgDurationExceeded,
      todayExecution,
      typicalStartMinuteOfDay,
      recentExecutions: execs.filter((e) => e.status !== RUNNING_STATUS).slice(0, 15),
    });
  }

  // Sort: red first, then yellow, then green; within each group, by project name
  jobs.sort((a, b) => {
    const healthOrder = { red: 0, yellow: 1, green: 2 };
    const diff = healthOrder[a.health] - healthOrder[b.health];
    if (diff !== 0) return diff;
    return a.project.localeCompare(b.project);
  });

  // Running jobs detail
  const runningJobs: RunningJob[] = jobs
    .filter((j) => j.isCurrentlyRunning)
    .map((j) => ({
      execution_id: j.lastExecution!.execution_id,
      folder: j.folder,
      project: j.project,
      startedAt: j.lastExecution!.start_time ?? "",
      elapsedSeconds: j.currentElapsedSeconds ?? 0,
      avgDurationSeconds: j.avgDurationSeconds,
      possiblyHanging: j.avgDurationExceeded,
    }));

  // Recent failures (last 7 days)
  const recentFailures: RecentFailure[] = executions
    .filter((e) => {
      const t = e.start_time ? new Date(e.start_time) : null;
      return FAILED_STATUSES.has(e.status) && t && t >= sevenDaysAgo;
    })
    .slice(0, 50)
    .map((e) => {
      const errors = errorsByExecId.get(e.execution_id) ?? [];
      const topError = errors[0]?.message ?? "";
      return {
        execution_id: e.execution_id,
        jobName: `${e.folder_name} / ${e.project_name}`,
        startedAt: e.start_time ?? "",
        durationSeconds: e.duration_seconds,
        errorMessage: topError.slice(0, 200),
      };
    });

  // Summary
  const failedLast24h = executions.filter((e) => {
    const t = e.start_time ? new Date(e.start_time) : null;
    return FAILED_STATUSES.has(e.status) && t && t >= oneDayAgo;
  }).length;

  const allSevenDayFinished = executions.filter((e) => {
    const t = e.start_time ? new Date(e.start_time) : null;
    return e.status !== RUNNING_STATUS && t && t >= sevenDaysAgo;
  });
  const sevenDaySuccessTotal = allSevenDayFinished.filter((e) => SUCCESS_STATUSES.has(e.status)).length;
  const sevenDaySuccessRate =
    allSevenDayFinished.length > 0
      ? Math.round((sevenDaySuccessTotal / allSevenDayFinished.length) * 100)
      : 100;

  const persistentFailureCount = jobs.filter((j) => j.health === "red").length;

  return {
    generatedAt,
    summary: {
      runningCount: runningJobs.length,
      runningJobNames: runningJobs.map((r) => r.project),
      failedLast24h,
      sevenDaySuccessRate,
      persistentFailureCount,
    },
    runningJobs,
    jobs,
    recentFailures,
  };
}

export { formatDuration };
