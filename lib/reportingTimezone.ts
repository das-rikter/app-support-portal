// The one time zone used for REPORTING: range boundaries, month grouping,
// "today" and YTD. Defined once here as an IANA zone name, never as a fixed
// "-7" offset, so it stays correct even if the zone's rules ever change.
// (Form input and display still use the viewer's browser time zone.)
export const REPORTING_TIME_ZONE = "America/Phoenix";

export interface ZonedParts {
  year: number;
  month: number; // 1-12
  day: number;
  hour: number;
  minute: number;
  second: number;
}

// One formatter, reused (creating Intl formatters is relatively slow).
const formatter = new Intl.DateTimeFormat("en-US", {
  timeZone: REPORTING_TIME_ZONE,
  hourCycle: "h23",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
});

/** The wall-clock date and time of an instant in the reporting time zone. */
export function zonedParts(date: Date): ZonedParts {
  const parts = formatter.formatToParts(date);
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((p) => p.type === type)?.value);
  return {
    year: get("year"),
    month: get("month"),
    day: get("day"),
    hour: get("hour"),
    minute: get("minute"),
    second: get("second"),
  };
}

// How far the reporting zone's wall clock is from UTC at `date`, in ms
// (e.g. -7h for Phoenix). Found by reading the wall clock and comparing.
function offsetMs(date: Date): number {
  const p = zonedParts(date);
  const wallAsUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return wallAsUtc - Math.floor(date.getTime() / 1000) * 1000;
}

/**
 * The instant at which the reporting zone's wall clock shows the given date and
 * time. Month is 1-12; day overflow rolls over like Date.UTC (day 32 = next month).
 * Two passes so it would also be right across a daylight-saving change.
 */
export function zonedTimeToInstant(year: number, month: number, day: number, hour = 0, minute = 0): Date {
  const guess = Date.UTC(year, month - 1, day, hour, minute);
  const first = guess - offsetMs(new Date(guess));
  return new Date(guess - offsetMs(new Date(first)));
}

/** Calendar year of `date` in the reporting zone ("now" if omitted). */
export function reportingYear(date: Date = new Date()): number {
  return zonedParts(date).year;
}
