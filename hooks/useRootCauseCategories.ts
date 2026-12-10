import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { fetchJson } from "@/lib/fetch-utils";
import type { RootCauseCategoryOption } from "@/lib/rootCauseCategories";
import type { NewRootCauseCategory } from "@/schemas";

const categoryKeys = { all: ["root-cause-categories"] as const };

// Every category, active and inactive, in display order. The list rarely
// changes, so it stays fresh for 5 minutes; adding one refreshes it at once.
export function useRootCauseCategories() {
  return useQuery({
    queryKey: categoryKeys.all,
    queryFn: () => fetchJson<RootCauseCategoryOption[]>("/api/root-cause-categories"),
    staleTime: 5 * 60 * 1000,
  });
}

// Admin only. Resolves with the new category (including its generated value).
export function useCreateRootCauseCategory() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: NewRootCauseCategory) =>
      fetchJson<RootCauseCategoryOption>("/api/root-cause-categories", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: categoryKeys.all }),
  });
}
