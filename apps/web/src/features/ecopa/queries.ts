import { keepPreviousData } from "@tanstack/react-query";
import { getRouteApi } from "@tanstack/react-router";

import {
  useGetEcopaIntegration,
  useListEcopaReconcileRuns,
} from "@/api/generated/endpoints/platform/platform";
import { usePermissions } from "@/shared/lib/permissions";

const syncRoute = getRouteApi("/_app/platform/ecopa/sync");

export function useCanManagePlatform(): boolean {
  return usePermissions()?.manage_platform === true;
}

export function useEcopaIntegration(enabled: boolean) {
  return useGetEcopaIntegration({ query: { enabled } });
}

export function useReconcileRuns(enabled: boolean) {
  const search = syncRoute.useSearch();
  return useListEcopaReconcileRuns(
    { limit: search.limit, ...(search.cursor ? { cursor: search.cursor } : {}) },
    { query: { enabled, placeholderData: keepPreviousData } },
  );
}
