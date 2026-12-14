import { keepPreviousData } from "@tanstack/react-query";
import { getRouteApi } from "@tanstack/react-router";

import {
  useGetEcopaIntegration,
  useListEcopaReconcileRuns,
} from "@/api/generated/endpoints/platform/platform";
import { usePermissions } from "@/shared/lib/permissions";

const syncRoute = getRouteApi("/_app/platform/ecopa/sync");

/**
 * Display gate (fail closed): only `/me.permissions.manage_platform === true` (platform admin)
 * opens the screen. The API enforces it on every call (403 `platform_admin_required`).
 */
export function useCanManagePlatform(): boolean {
  return usePermissions()?.manage_platform === true;
}

/** GET /platform/ecopa: non-secret settings and `has_*` flags only (never secret values). */
export function useEcopaIntegration(enabled: boolean) {
  return useGetEcopaIntegration({ query: { enabled } });
}

/** GET /platform/ecopa/reconcile/runs for the URL's cursor/limit (newest first). */
export function useReconcileRuns(enabled: boolean) {
  const search = syncRoute.useSearch();
  return useListEcopaReconcileRuns(
    { limit: search.limit, ...(search.cursor ? { cursor: search.cursor } : {}) },
    { query: { enabled, placeholderData: keepPreviousData } },
  );
}
