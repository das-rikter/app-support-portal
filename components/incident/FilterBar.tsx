"use client";

import type { IncidentRangeState } from "@/hooks/useIncidentRange";
import { RANGE_PRESETS, rangeDays, type RangePreset } from "@/lib/dateRanges";
import { getProducts, getYears } from "@/lib/incidentUtils";
import { reportingYear } from "@/lib/reportingTimezone";
import { useIncidentStore } from "@/store/useIncidentStore";

const selectClass =
  "border border-sidebar-border rounded-md px-3 py-1.5 text-sm bg-background text-foreground focus:outline-none focus:border-[#d66a06] cursor-pointer";
const labelClass = "text-xs font-bold text-muted-foreground uppercase tracking-wide";

export function FilterBar({ rangeState }: { rangeState: IncidentRangeState }) {
  const filters = useIncidentStore((s) => s.filters);
  const filtered = useIncidentStore((s) => s.filtered);
  const incidents = useIncidentStore((s) => s.incidents);
  const setFilters = useIncidentStore((s) => s.setFilters);
  const resetFilters = useIncidentStore((s) => s.resetFilters);
  const r = rangeState;

  const products = getProducts(incidents);
  // Years with incidents, plus the current year, newest first.
  const years = [...new Set([...getYears(incidents).map(Number), reportingYear(), r.year])].sort((a, b) => b - a);

  function reset() {
    resetFilters();
    r.resetRange();
  }

  return (
    <div className="mb-4 mt-6">
      <div className="flex flex-wrap gap-3 items-center">
        <div className="flex items-center gap-2">
          <span className={labelClass}>Range</span>
          <select className={selectClass} value={r.preset} onChange={(e) => r.choosePreset(e.target.value as RangePreset)}>
            {RANGE_PRESETS.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
          </select>
          {r.preset === "year" && (
            <select aria-label="Year" className={selectClass} value={r.year} onChange={(e) => r.setYear(Number(e.target.value))}>
              {years.map((y) => <option key={y} value={y}>{y}</option>)}
            </select>
          )}
          {r.preset === "custom" && (
            <>
              <input type="date" aria-label="Start date" className={selectClass} value={r.customStart}
                onChange={(e) => r.setCustom({ start: e.target.value })} />
              <span className="text-xs text-muted-foreground">to</span>
              <input type="date" aria-label="End date (included)" className={selectClass} value={r.customEnd}
                onChange={(e) => r.setCustom({ end: e.target.value })} />
            </>
          )}
        </div>

        <div className="flex items-center gap-2">
          <span className={labelClass}>Product</span>
          <select className={selectClass} value={filters.product} onChange={(e) => setFilters({ product: e.target.value })}>
            <option value="">All products</option>
            {products.map((p) => <option key={p} value={p}>{p}</option>)}
          </select>
        </div>

        <div className="flex items-center gap-2">
          <span className={labelClass}>Severity</span>
          <select className={selectClass} value={filters.severity} onChange={(e) => setFilters({ severity: e.target.value })}>
            <option value="">All severity</option>
            <option value="P1">P1 – Critical</option>
            <option value="P2">P2 – High</option>
            <option value="P3">P3 – Medium</option>
            <option value="P4">P4 – Low</option>
          </select>
        </div>

        <div className="flex items-center gap-2">
          <span className={labelClass}>Ownership</span>
          <select className={selectClass} value={filters.ownership} onChange={(e) => setFilters({ ownership: e.target.value })}>
            <option value="">All</option>
            <option value="Internal">Internal</option>
            <option value="External">External</option>
          </select>
        </div>

        <label className="flex items-center gap-2 text-sm text-foreground cursor-pointer">
          <input type="checkbox" className="accent-[#d66a06]" checked={r.includeNoImpact}
            onChange={(e) => r.setIncludeNoImpact(e.target.checked)} />
          Include no-impact incidents
        </label>

        <button
          onClick={reset}
          className="px-3 py-1.5 rounded-md border border-sidebar-border bg-background text-sm font-semibold text-foreground hover:border-[#d66a06] hover:text-[#d66a06] transition-colors"
        >
          Reset
        </button>
      </div>

      <div className="mt-2 text-xs text-muted-foreground">
        {r.rangeError ? (
          <span role="alert" className="text-destructive font-semibold">{r.rangeError}</span>
        ) : r.range ? (
          <>
            {rangeDays(r.range).first} to {rangeDays(r.range).last} (Phoenix time) ·{" "}
            <span className="font-semibold">{filtered.length} of {incidents.length} incidents</span>
          </>
        ) : null}
      </div>
    </div>
  );
}
