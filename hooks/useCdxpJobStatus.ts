import { useQuery } from "@tanstack/react-query";
import { fetchJson } from "@/lib/fetch-utils";
import type { CdxpJobStatusResponse } from "@/types/cdxp-job-status";

export function useCdxpJobStatus() {
  return useQuery({
    queryKey: ["cdxp-job-status"],
    queryFn: () => fetchJson<CdxpJobStatusResponse>("/api/cdxp-job-status"),
    refetchInterval: 5 * 60 * 1000,
    staleTime: 4 * 60 * 1000,
    refetchOnWindowFocus: false,
    retry: 2,
  });
}
