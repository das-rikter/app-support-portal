import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { Incident } from "@/types/incident";
import type { IncidentForm } from "@/schemas";
import { fetchJson } from "@/lib/fetch-utils";

export const incidentKeys = {
  all: ["incidents"] as const,
  lists: () => [...incidentKeys.all, "list"] as const,
  detail: (id: number) => [...incidentKeys.all, "detail", id] as const,
  causes: () => [...incidentKeys.all, "causes"] as const,
};

export function useIncidents() {
  return useQuery({
    queryKey: incidentKeys.lists(),
    queryFn: () => fetchJson<Incident[]>("/api/incidents"),
  });
}

export function useCreateIncident() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: IncidentForm) =>
      fetchJson<Incident>("/api/incidents", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: incidentKeys.all }),
  });
}

export function useUpdateIncident() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...payload }: IncidentForm & { id: number }) =>
      fetchJson<Incident>(`/api/incidents/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: incidentKeys.all }),
  });
}

export function useDeleteIncident() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: number) =>
      fetchJson<{ success: boolean }>(`/api/incidents/${id}`, { method: "DELETE" }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: incidentKeys.all }),
  });
}

export function useAcknowledgeIncident() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: number) =>
      fetchJson<Incident>(`/api/incidents/${id}/acknowledge`, { method: "POST" }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: incidentKeys.lists() }),
  });
}

// "Start response": stamps engagedAt once (never overwrites).
export function useEngageIncident() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: number) =>
      fetchJson<Incident>(`/api/incidents/${id}/engage`, { method: "POST" }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: incidentKeys.lists() }),
  });
}

export interface StatusReportSyncResult {
  created: number;
  resolved: number;
  syncedAt: string;
}

const SYNC_INTERVAL_MS = 5 * 60 * 1000;

// Better Stack status report sync (Admin page only). Written as a query rather
// than a mutation so React Query runs it on page open and every 5 minutes while
// the page is open; refetch() is the "Sync from Better Stack" button. It changes
// data, so it refreshes the incident list whenever it created or resolved one.
export function useStatusReportSync() {
  const queryClient = useQueryClient();
  return useQuery({
    queryKey: ["betterstack", "status-report-sync"],
    queryFn: async () => {
      const result = await fetchJson<StatusReportSyncResult>("/api/betterstack/status-reports/sync", { method: "POST" });
      if (result.created || result.resolved) {
        await queryClient.invalidateQueries({ queryKey: incidentKeys.all });
      }
      return result;
    },
    refetchInterval: SYNC_INTERVAL_MS,
    refetchOnWindowFocus: false,
    staleTime: 60 * 1000, // going back to the page within a minute doesn't sync again
    retry: false,         // a failed sync shows its error; the next interval tries again
  });
}

// Causes already in use (most used first), for the form's suggestion list.
// Its key sits under incidentKeys.all, so saving an incident refreshes it too.
export function useIncidentCauses() {
  return useQuery({
    queryKey: incidentKeys.causes(),
    queryFn: () => fetchJson<{ cause: string; count: number }[]>("/api/incidents/causes"),
  });
}
