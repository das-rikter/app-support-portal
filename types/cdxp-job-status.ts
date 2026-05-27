export type JobHealth = "green" | "yellow" | "red";

export interface SsisExecution {
  execution_id: number;
  folder_name: string;
  project_name: string;
  package_name: string;
  status: number;
  start_time: string | null;
  end_time: string | null;
  machine_name: string;
  duration_seconds: number | null;
}

export interface SsisErrorMessage {
  execution_id: number;
  message_time: string;
  message_type: number;
  message: string;
}

export interface DaySparkDot {
  date: string;
  status: "success" | "failed" | "none";
}

export interface JobStats {
  jobKey: string;
  folder: string;
  project: string;
  package: string;
  health: JobHealth;
  lastExecution: SsisExecution | null;
  lastRunErrors: SsisErrorMessage[];
  sevenDayDots: DaySparkDot[];
  thirtyDayTotal: number;
  thirtyDaySuccess: number;
  thirtyDayFail: number;
  successRate: number;
  avgDurationSeconds: number | null;
  maxDurationSeconds: number | null;
  isCurrentlyRunning: boolean;
  currentElapsedSeconds: number | null;
  avgDurationExceeded: boolean;
  todayExecution: SsisExecution | null;
  typicalStartMinuteOfDay: number | null;
  recentExecutions: SsisExecution[];
}

export interface RunningJob {
  execution_id: number;
  folder: string;
  project: string;
  startedAt: string;
  elapsedSeconds: number;
  avgDurationSeconds: number | null;
  possiblyHanging: boolean;
}

export interface RecentFailure {
  execution_id: number;
  jobName: string;
  startedAt: string;
  durationSeconds: number | null;
  errorMessage: string;
}

export interface CdxpSummary {
  runningCount: number;
  runningJobNames: string[];
  failedLast24h: number;
  sevenDaySuccessRate: number;
  persistentFailureCount: number;
}

export interface CdxpJobStatusResponse {
  generatedAt: string;
  summary: CdxpSummary;
  runningJobs: RunningJob[];
  jobs: JobStats[];
  recentFailures: RecentFailure[];
}
