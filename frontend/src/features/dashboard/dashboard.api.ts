import { useQuery } from "@tanstack/react-query";
import type { Dashboard, DashboardFilters } from "@finsight/shared";
import { request } from "../auth/api";

export function useDashboard(userId: string, filters: DashboardFilters) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) if (value) params.set(key, value);
  return useQuery({
    queryKey: ["dashboard", userId, filters],
    queryFn: async () => {
      const data = await request<Dashboard>("/dashboard?" + params);
      if (!data?.totals) throw new Error("DASHBOARD_UNAVAILABLE");
      return data;
    },
    staleTime: 60000,
    retry: false,
  });
}
