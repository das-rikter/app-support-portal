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

// Causes already in use (most used first), for the form's suggestion list.
// Its key sits under incidentKeys.all, so saving an incident refreshes it too.
export function useIncidentCauses() {
  return useQuery({
    queryKey: incidentKeys.causes(),
    queryFn: () => fetchJson<{ cause: string; count: number }[]>("/api/incidents/causes"),
  });
}
