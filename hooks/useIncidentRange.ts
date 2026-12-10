"use client";

// The Incident Tracking date range and no-impact toggle, kept in the URL so a
// view can be bookmarked or shared, e.g.
//   /incident-tracking?range=year&year=2025
//   /incident-tracking?view=process&range=custom&start=2026-01-01&end=2026-03-31&noimpact=exclude
// Defaults (last 6 months, include no-impact) are left out of the URL.
// Range math uses America/Phoenix (lib/dateRanges.ts).

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useMemo, useState } from 'react';
import { DEFAULT_RANGE_PRESET, RANGE_PRESETS, getRange, rangeDays, type DateRange, type RangePreset } from '@/lib/dateRanges';
import { reportingYear } from '@/lib/reportingTimezone';

const PRESET_VALUES = RANGE_PRESETS.map((p) => p.value);

export interface IncidentRangeState {
  preset: RangePreset;
  customStart: string;
  customEnd: string;
  year: number;
  includeNoImpact: boolean;
  range: DateRange | null; // null while a custom range is invalid
  rangeError: string | null;
  choosePreset: (preset: RangePreset) => void;
  setCustom: (changes: { start?: string; end?: string }) => void;
  setYear: (year: number) => void;
  setIncludeNoImpact: (include: boolean) => void;
  resetRange: () => void;
}

export function useIncidentRange(): IncidentRangeState {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [now] = useState(() => new Date()); // fixed for this page visit, so numbers don't drift

  // Read the URL. Bad values fall back to the defaults.
  const presetParam = searchParams.get('range') as RangePreset | null;
  const preset = presetParam && PRESET_VALUES.includes(presetParam) ? presetParam : DEFAULT_RANGE_PRESET;
  const customStart = searchParams.get('start') ?? '';
  const customEnd = searchParams.get('end') ?? '';
  const yearParam = Number(searchParams.get('year'));
  const year = Number.isInteger(yearParam) && yearParam > 1900 ? yearParam : reportingYear(now);
  const includeNoImpact = searchParams.get('noimpact') !== 'exclude';

  // A custom range can be invalid while the user is still typing.
  const { range, rangeError } = useMemo(() => {
    try {
      return { range: getRange(preset, now, { start: customStart, end: customEnd, year }), rangeError: null };
    } catch (e) {
      return { range: null, rangeError: e instanceof Error ? e.message : 'Invalid range' };
    }
  }, [preset, customStart, customEnd, year, now]);

  // Change some URL parameters and keep the rest (including ?view=).
  function update(changes: Record<string, string | null>) {
    const params = new URLSearchParams(searchParams.toString());
    for (const [key, value] of Object.entries(changes)) {
      if (value === null || value === '') params.delete(key);
      else params.set(key, value);
    }
    const query = params.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  }

  function choosePreset(next: RangePreset) {
    const clear = { start: null, end: null, year: null };
    if (next === 'custom') {
      // Start the custom range from whatever is showing now, so it's a small edit.
      const days = rangeDays(range ?? getRange(DEFAULT_RANGE_PRESET, now));
      update({ ...clear, range: 'custom', start: days.first, end: days.last });
    } else if (next === 'year') {
      update({ ...clear, range: 'year', year: String(reportingYear(now)) });
    } else {
      update({ ...clear, range: next === DEFAULT_RANGE_PRESET ? null : next });
    }
  }

  return {
    preset, customStart, customEnd, year, includeNoImpact, range, rangeError,
    choosePreset,
    setCustom: (changes) => update(changes),
    setYear: (y) => update({ year: String(y) }),
    setIncludeNoImpact: (include) => update({ noimpact: include ? null : 'exclude' }),
    resetRange: () => update({ range: null, start: null, end: null, year: null, noimpact: null }),
  };
}
