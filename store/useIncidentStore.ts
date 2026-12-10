import { create } from 'zustand';
import { devtools } from 'zustand/middleware';
import type { Incident, IncidentView } from '@/types/incident';
import { isInRange, type DateRange } from '@/lib/dateRanges';
import { affectsProduct } from '@/lib/incidentUtils';

// Filters for the Incident Tracking page. The date range and the no-impact
// toggle come from the URL (see hooks/useIncidentRange.ts, wired up in the
// page); product, severity and ownership are only kept here.
export interface IncidentFilters {
  range: DateRange | null; // null until the page has read the URL
  includeNoImpact: boolean;
  product: string;
  severity: string;
  ownership: string; // '' | 'Internal' | 'External'
}

interface IncidentState {
  filters: IncidentFilters;
  incidents: Incident[];
  /** Every filter applied, including the date range. What most charts use. */
  filtered: Incident[];
  /** Every filter EXCEPT the date range. For the standing last-12-months chart. */
  filteredAnyDate: Incident[];
  activeView: IncidentView;
  setView: (view: IncidentView) => void;
  setFilters: (filters: Partial<IncidentFilters>) => void;
  resetFilters: () => void;
  setIncidents: (incidents: Incident[]) => void;
}

const DEFAULT_FILTERS: IncidentFilters = {
  range: null,
  includeNoImpact: true,
  product: '',
  severity: '',
  ownership: '',
};

function matchesNonDateFilters(d: Incident, f: IncidentFilters): boolean {
  if (!f.includeNoImpact && d.impactLevel === 'none') return false;
  if (f.product && !affectsProduct(d, f.product)) return false; // multi-app incidents match each of their products
  if (f.severity && d.severity !== f.severity) return false;
  if (f.ownership === 'Internal' && !d.dasCaused) return false;
  if (f.ownership === 'External' && d.dasCaused) return false;
  return true;
}

function applyFilters(incidents: Incident[], filters: IncidentFilters) {
  const filteredAnyDate = incidents.filter((d) => matchesNonDateFilters(d, filters));
  const filtered = filters.range
    ? filteredAnyDate.filter((d) => isInRange(d.impactStart, filters.range!))
    : filteredAnyDate;
  return { filtered, filteredAnyDate };
}

export const useIncidentStore = create<IncidentState>()(
  devtools(
    (set) => ({
      filters: DEFAULT_FILTERS,
      incidents: [],
      filtered: [],
      filteredAnyDate: [],
      activeView: 'overview',

      setView: (view) => set({ activeView: view }),

      setFilters: (newFilters) =>
        set((s) => {
          const filters = { ...s.filters, ...newFilters };
          return { filters, ...applyFilters(s.incidents, filters) };
        }),

      // Clears product / severity / ownership. The range and no-impact toggle
      // live in the URL, so the FilterBar resets those there.
      resetFilters: () =>
        set((s) => {
          const filters = { ...s.filters, product: '', severity: '', ownership: '' };
          return { filters, ...applyFilters(s.incidents, filters) };
        }),

      setIncidents: (incidents) =>
        set((s) => ({ incidents, ...applyFilters(incidents, s.filters) })),
    }),
    { name: 'IncidentStore' }
  )
);
