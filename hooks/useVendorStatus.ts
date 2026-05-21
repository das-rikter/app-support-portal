// hooks/useVendorStatus.ts

import { useQuery } from "@tanstack/react-query";
import { VendorStatusResult } from "@/types/statuspage-api";

async function fetchVendorStatuses(): Promise<VendorStatusResult[]> {
    const res = await fetch("/api/vendor-status");
    if (!res.ok) throw new Error("Failed to fetch vendor statuses");
    return res.json();
}

export function useVendorStatus() {
    return useQuery({
        queryKey: ["vendor-status"],
        queryFn: fetchVendorStatuses,
        refetchInterval: 5 * 60 * 1000,
        staleTime: 4 * 60 * 1000,
        refetchOnWindowFocus: false,
        retry: 2,
    });
}