"use client";

import { useEffect, useState } from "react";
import type { JobStats } from "@/types/cdxp-job-status";

// Eastern Daylight Time = UTC-4h
const EASTERN_OFFSET_MS = -4 * 60 * 60 * 1000;
const DAY_MIN = 24 * 60;

const HOUR_MARKS = [0, 2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22, 24];
const LABEL_W = "11rem";

const FAILED_STATUSES = new Set([4, 6]);

function toEasternMin(utcIso: string): number {
  const d = new Date(new Date(utcIso).getTime() + EASTERN_OFFSET_MS);
  return d.getUTCHours() * 60 + d.getUTCMinutes();
}

function pct(minutes: number): string {
  return `${((Math.max(0, minutes) / DAY_MIN) * 100).toFixed(4)}%`;
}

function fmtHour(h: number): string {
  if (h === 0 || h === 24) return "12a";
  if (h === 12) return "12p";
  return h < 12 ? `${h}a` : `${h - 12}p`;
}

function fmtTime(min: number): string {
  const h = Math.floor(((min % DAY_MIN) + DAY_MIN) % DAY_MIN / 60);
  const m = Math.round(min % 60);
  const ampm = h >= 12 ? "PM" : "AM";
  return `${h % 12 || 12}:${m.toString().padStart(2, "0")} ${ampm}`;
}

function fmtSec(sec: number | null): string {
  if (sec === null) return "—";
  if (sec < 60) return `${sec}s`;
  const m = Math.floor(sec / 60);
  return m < 60 ? `${m}m` : `${Math.floor(m / 60)}h ${m % 60}m`;
}

interface Bar {
  startMin: number;
  widthMin: number;
  isActual: boolean;
  isRunning: boolean;
  isFailed: boolean;
  isCancelled: boolean;
  tooltip: string;
  // Running-job projection fields
  expectedEndMin?: number;
  isOverrunning?: boolean;
}

function computeBar(job: JobStats, nowMin: number): Bar | null {
  if (job.todayExecution) {
    const exec = job.todayExecution;
    if (!exec.start_time) return null;

    const startMin = toEasternMin(exec.start_time);
    const isRunning = exec.status === 2;
    const isFailed = FAILED_STATUSES.has(exec.status);
    const isCancelled = exec.status === 3;

    let endMin: number;
    if (exec.end_time) {
      endMin = toEasternMin(exec.end_time);
      if (endMin < startMin) endMin += DAY_MIN;
    } else if (isRunning) {
      endMin = nowMin >= startMin ? nowMin : startMin + 1;
    } else {
      endMin = startMin + Math.round((job.avgDurationSeconds ?? 300) / 60);
    }

    const clampedEnd = Math.min(endMin, DAY_MIN);
    const widthMin = Math.max(clampedEnd - startMin, 1);
    const endLabel = exec.end_time ? fmtTime(toEasternMin(exec.end_time)) : isRunning ? "running" : "?";

    // For running jobs, compute expected end and overrun state
    let expectedEndMin: number | undefined;
    let isOverrunning: boolean | undefined;
    if (isRunning && job.avgDurationSeconds) {
      expectedEndMin = Math.min(startMin + Math.round(job.avgDurationSeconds / 60), DAY_MIN);
      isOverrunning = nowMin > expectedEndMin;
    }

    return {
      startMin,
      widthMin,
      isActual: true,
      isRunning,
      isFailed,
      isCancelled,
      tooltip: `${fmtTime(startMin)} → ${endLabel} · ${fmtSec(exec.duration_seconds)}`,
      expectedEndMin,
      isOverrunning,
    };
  }

  if (job.typicalStartMinuteOfDay !== null) {
    const startMin = job.typicalStartMinuteOfDay;
    const durationMin = Math.max(Math.round((job.avgDurationSeconds ?? 300) / 60), 2);
    const widthMin = Math.min(durationMin, DAY_MIN - startMin);
    return {
      startMin,
      widthMin: Math.max(widthMin, 2),
      isActual: false,
      isRunning: false,
      isFailed: false,
      isCancelled: false,
      tooltip: `Expected ~${fmtTime(startMin)} · avg ${fmtSec(job.avgDurationSeconds)}`,
    };
  }

  return null;
}

export function DailyTimeline({ jobs }: { jobs: JobStats[] }) {
  const [nowMin, setNowMin] = useState(() => toEasternMin(new Date().toISOString()));

  useEffect(() => {
    const id = setInterval(() => setNowMin(toEasternMin(new Date().toISOString())), 60_000);
    return () => clearInterval(id);
  }, []);

  const nowPct = (nowMin / DAY_MIN) * 100;

  const todayLabel = new Date(Date.now() + EASTERN_OFFSET_MS).toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
  });

  return (
    <div className="rounded-2xl border border-border bg-card shadow-xs overflow-hidden">
      {/* Header */}
      <div className="px-5 py-3 border-b border-border flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-bold text-foreground">Daily Timeline</h2>
          <p className="text-xs text-muted-foreground mt-0.5">{todayLabel} · Eastern Time</p>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-[11px] text-muted-foreground">
          <span className="flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-4 rounded-sm bg-emerald-500" />
            Completed
          </span>
          <span className="flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-4 rounded-sm bg-red-500" />
            Failed
          </span>
          <span className="flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-4 rounded-sm bg-blue-500" />
            Running
          </span>
          <span className="flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-4 rounded-sm bg-blue-200/60 border border-dashed border-blue-400" />
            ETA
          </span>
          <span className="flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-4 rounded-sm border border-dashed border-muted-foreground/50 bg-muted/30" />
            Expected
          </span>
        </div>
      </div>

      <div className="px-4 pt-3 pb-5 overflow-x-auto">
        <div style={{ minWidth: "520px" }}>

          {/* Hour label row */}
          <div className="flex mb-0.5">
            <div style={{ width: LABEL_W }} className="shrink-0" />
            <div className="flex-1 relative h-5">
              {HOUR_MARKS.map((h) =>
                h < 24 ? (
                  <span
                    key={h}
                    className="absolute text-[10px] text-muted-foreground -translate-x-1/2 select-none"
                    style={{ left: pct(h * 60) }}
                  >
                    {fmtHour(h)}
                  </span>
                ) : null
              )}
            </div>
          </div>

          {/* Job rows with shared overlay */}
          <div className="relative">
            {/* Shared overlay: past shading, grid lines, now line */}
            <div
              className="absolute top-0 bottom-0 pointer-events-none z-0"
              style={{ left: LABEL_W, right: 0 }}
            >
              {/* Past shading */}
              <div
                className="absolute top-0 bottom-0 bg-muted/25"
                style={{ left: 0, width: `${nowPct}%` }}
              />
              {/* Hour grid lines */}
              {HOUR_MARKS.map((h) => (
                <div
                  key={h}
                  className="absolute top-0 bottom-0 w-px bg-border/50"
                  style={{ left: pct(h * 60) }}
                />
              ))}
              {/* Now line */}
              <div
                className="absolute top-0 bottom-0 z-10"
                style={{ left: `${nowPct}%` }}
              >
                <div className="absolute top-0 bottom-0 w-0.5 bg-orange-400/80" />
                <span className="absolute top-1 left-1 text-[9px] font-semibold text-orange-400 select-none whitespace-nowrap">
                  {fmtTime(nowMin)}
                </span>
              </div>
            </div>

            {/* Rows */}
            {jobs.map((job) => {
              const bar = computeBar(job, nowMin);

              return (
                <div
                  key={job.jobKey}
                  className={`relative flex items-center border-b border-border/30 last:border-0 ${
                    job.isCurrentlyRunning && job.avgDurationSeconds ? "h-12" : "h-9"
                  }`}
                >
                  {/* Job label */}
                  <div
                    style={{ width: LABEL_W }}
                    className="relative z-10 shrink-0 pr-2 flex items-center gap-1.5 overflow-hidden"
                  >
                    <span
                      className={`h-2 w-2 rounded-full shrink-0 ${
                        job.health === "green"
                          ? "bg-emerald-500"
                          : job.health === "yellow"
                          ? "bg-yellow-400"
                          : "bg-red-500"
                      }`}
                    />
                    <p className="text-xs font-medium text-foreground truncate leading-tight">
                      {job.project}
                    </p>
                  </div>

                  {/* Track */}
                  <div className="relative flex-1 h-5 z-10">
                    {bar ? (
                      <>
                        {/* Main bar */}
                        <div
                          title={bar.tooltip}
                          className={`absolute top-0 h-full cursor-default ${
                            !bar.isActual
                              ? "rounded-sm border border-dashed border-muted-foreground/50 bg-muted/30"
                              : bar.isRunning
                              ? `bg-blue-500 animate-pulse ${bar.expectedEndMin ? "rounded-l-sm" : "rounded-sm"}`
                              : bar.isFailed
                              ? "rounded-sm bg-red-500"
                              : bar.isCancelled
                              ? "rounded-sm bg-yellow-400"
                              : "rounded-sm bg-emerald-500"
                          }`}
                          style={{
                            left: pct(bar.startMin),
                            width: pct(bar.widthMin),
                            minWidth: "4px",
                          }}
                        />

                        {/* Projected remaining segment (not overrunning) */}
                        {bar.isRunning && bar.expectedEndMin && !bar.isOverrunning && (
                          <div
                            title={`ETA ${fmtTime(bar.expectedEndMin)}`}
                            className="absolute top-0 h-full rounded-r-sm border border-dashed border-blue-400 bg-blue-200/40 dark:bg-blue-500/20 cursor-default"
                            style={{
                              left: pct(bar.startMin + bar.widthMin),
                              width: pct(bar.expectedEndMin - (bar.startMin + bar.widthMin)),
                              minWidth: "4px",
                            }}
                          />
                        )}

                        {/* Overrun segment — running past expected */}
                        {bar.isRunning && bar.isOverrunning && bar.expectedEndMin && (
                          <div
                            title={`Running past avg (expected ${fmtTime(bar.expectedEndMin)})`}
                            className="absolute top-0 h-full rounded-r-sm bg-amber-400/70 animate-pulse cursor-default"
                            style={{
                              left: pct(bar.expectedEndMin),
                              width: pct(bar.startMin + bar.widthMin - bar.expectedEndMin),
                              minWidth: "4px",
                            }}
                          />
                        )}

                        {/* ETA tick mark + label */}
                        {bar.isRunning && bar.expectedEndMin && (
                          <div
                            className="absolute top-0 bottom-0 pointer-events-none"
                            style={{ left: pct(bar.expectedEndMin) }}
                          >
                            <div className={`absolute top-0 bottom-0 w-0.5 ${bar.isOverrunning ? "bg-amber-500" : "bg-blue-400"}`} />
                            <span className={`absolute -bottom-4 left-0.5 text-[9px] font-semibold whitespace-nowrap select-none ${bar.isOverrunning ? "text-amber-500" : "text-blue-400"}`}>
                              {bar.isOverrunning ? "⚠ " : ""}{fmtTime(bar.expectedEndMin)}
                            </span>
                          </div>
                        )}
                      </>
                    ) : (
                      <span className="absolute inset-y-0 flex items-center text-[10px] italic text-muted-foreground/40">
                        no data
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
