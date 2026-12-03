// Reporting date ranges. Pure functions: "now" is always passed in, so tests
// are deterministic. All calendar math uses the reporting time zone
// (America/Phoenix, see lib/reportingTimezone.ts).
//
// A range is half-open: start <= t < end.
import { zonedParts, zonedTimeToInstant } from "@/lib/reportingTimezone";

export type RangePreset = "3m" | "6m" | "12m" | "ytd" | "custom";

export interface DateRange {
  start: Date; // inclusive
  end: Date;   // exclusive
}

export const RANGE_PRESETS: { value: RangePreset; label: string }[] = [
  { value: "3m", label: "Last 3 months" },
  { value: "6m", label: "Last 6 months" },
  { value: "12m", label: "Last 12 months" },
  { value: "ytd", label: "Year to date" },
  { value: "custom", label: "Custom" },
];

export const DEFAULT_RANGE_PRESET: RangePreset = "6m";

const MONTHS_BACK: Record<"3m" | "6m" | "12m", number> = { "3m": 3, "6m": 6, "12m": 12 };

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate(); // month is 1-12; day 0 = last day of that month
}

/**
 * Turns a preset into a range ending at `now`.
 *  - "3m" / "6m" / "12m": from midnight (Phoenix) on the same calendar day N
 *    months ago, up to now. If that day does not exist (May 31 minus 3 months),
 *    the last day of that month is used (Feb 28/29).
 *  - "ytd": from Jan 1 00:00 Phoenix of the current Phoenix year, up to now.
 *  - "custom": from midnight on `custom.start` through the END of `custom.end`
 *    (both "YYYY-MM-DD" Phoenix dates, end date inclusive). Throws a RangeError
 *    if a date is missing or invalid, or the start is after the end.
 */
export function getRange(
  preset: RangePreset,
  now: Date,
  custom?: { start: string; end: string }
): DateRange {
  if (preset === "custom") {
    const s = parseDay(custom?.start);
    const e = parseDay(custom?.end);
    if (!s || !e) throw new RangeError("Custom range needs a valid start and end date (YYYY-MM-DD)");
    const start = zonedTimeToInstant(s.year, s.month, s.day);
    const end = zonedTimeToInstant(e.year, e.month, e.day + 1); // midnight after the end date
    if (start.getTime() >= end.getTime()) throw new RangeError("Custom range start must be on or before the end date");
    return { start, end };
  }

  const today = zonedParts(now);
  if (preset === "ytd") {
    return { start: zonedTimeToInstant(today.year, 1, 1), end: now };
  }

  // Step back N calendar months, then clamp the day to that month's length.
  const totalMonths = today.year * 12 + (today.month - 1) - MONTHS_BACK[preset];
  const year = Math.floor(totalMonths / 12);
  const month = (totalMonths % 12) + 1;
  const day = Math.min(today.day, daysInMonth(year, month));
  return { start: zonedTimeToInstant(year, month, day), end: now };
}

/** The period of the same length that ends exactly where `range` starts. */
export function previousPeriod(range: DateRange): DateRange {
  const length = range.end.getTime() - range.start.getTime();
  return { start: new Date(range.start.getTime() - length), end: range.start };
}

/** True when the ISO timestamp falls in [start, end). */
export function isInRange(iso: string, range: DateRange): boolean {
  const t = new Date(iso).getTime();
  return t >= range.start.getTime() && t < range.end.getTime();
}

/** "YYYY-MM" month bucket of an instant, in Phoenix time. */
export function monthKey(date: Date | string): string {
  const p = zonedParts(typeof date === "string" ? new Date(date) : date);
  return `${p.year}-${String(p.month).padStart(2, "0")}`;
}

/** Every "YYYY-MM" bucket the range touches, oldest first (for month-by-month charts). */
export function monthsInRange(range: DateRange): string[] {
  const first = zonedParts(range.start);
  const last = zonedParts(new Date(range.end.getTime() - 1)); // end is exclusive
  const keys: string[] = [];
  let y = first.year;
  let m = first.month;
  while (y < last.year || (y === last.year && m <= last.month)) {
    keys.push(`${y}-${String(m).padStart(2, "0")}`);
    m += 1;
    if (m > 12) { m = 1; y += 1; }
  }
  return keys;
}

// "YYYY-MM-DD" -> parts, or null if missing or not a real calendar date.
function parseDay(s: string | undefined): { year: number; month: number; day: number } | null {
  const m = s?.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (month < 1 || month > 12 || day < 1 || day > daysInMonth(year, month)) return null;
  return { year, month, day };
}
