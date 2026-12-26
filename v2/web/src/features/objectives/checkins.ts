import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useNavigate, useRouter, useSearch } from "@tanstack/react-router";

import { ifMatch } from "@/api/client";

import {
  getGetDashboardDivisionQueryKey,
  getGetDashboardOverviewQueryKey,
} from "@/api/generated/endpoints/dashboard/dashboard";
import {
  getGetKpiQueryKey,
  getListKpiCheckinsQueryKey,
  getListKpisQueryKey,
  useDeleteKpiCheckin,
  useUpdateKpiCheckin,
  useUpsertKpiCheckin,
} from "@/api/generated/endpoints/kpis/kpis";
import type { KpiCheckin } from "@/api/generated/model/kpiCheckin";
import type { KpiCheckinUpdate } from "@/api/generated/model/kpiCheckinUpdate";
import type { KpiCheckinUpsert } from "@/api/generated/model/kpiCheckinUpsert";
import { getListObjectiveActivityQueryKey } from "@/api/generated/endpoints/objectives/objectives";
import { invalidateObjectiveTree } from "@/features/objectives/queries";
import { useIdempotentAction } from "@/shared/forms/use-idempotency-key";
import { skipNextDiscardGuard } from "@/shared/overlays/use-overlay-param";

export type CheckinTarget = { id: string; objective_id: string; division_id: string };

export function invalidateAfterCheckin(queryClient: QueryClient, kpi: CheckinTarget) {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: getGetKpiQueryKey(kpi.id) }),
    queryClient.invalidateQueries({ queryKey: getListKpiCheckinsQueryKey(kpi.id) }),
    queryClient.invalidateQueries({ queryKey: getListKpisQueryKey() }),
    invalidateObjectiveTree(queryClient, kpi.objective_id),
    queryClient.invalidateQueries({ queryKey: getGetDashboardOverviewQueryKey() }),
    queryClient.invalidateQueries({ queryKey: getGetDashboardDivisionQueryKey(kpi.division_id) }),
    queryClient.invalidateQueries({ queryKey: getListObjectiveActivityQueryKey(kpi.objective_id) }),
  ]);
}

export function invalidateAfterCheckins(queryClient: QueryClient, kpis: readonly CheckinTarget[]) {
  const onePerKpi = [...new Map(kpis.map((kpi) => [kpi.id, kpi])).values()];
  return Promise.all(onePerKpi.map((kpi) => invalidateAfterCheckin(queryClient, kpi)));
}

export function useUpsertCheckin(kpi: CheckinTarget | undefined) {
  const queryClient = useQueryClient();
  const mutation = useUpsertKpiCheckin();
  return useIdempotentAction(async (data: KpiCheckinUpsert & { kpiId: string }, key) => {
    const { kpiId, ...body } = data;
    const checkin = await mutation.mutateAsync({
      kpiId,
      data: body,
      headers: { "Idempotency-Key": key },
    });
    if (kpi) await invalidateAfterCheckin(queryClient, kpi);
    return checkin;
  });
}

export function useUpdateCheckin(kpi: CheckinTarget | undefined) {
  const queryClient = useQueryClient();
  const mutation = useUpdateKpiCheckin();
  return async (checkin: KpiCheckin, data: KpiCheckinUpdate) => {
    const updated = await mutation.mutateAsync({
      kpiId: checkin.kpi_id,
      checkinId: checkin.id,
      data,
      headers: { "If-Match": ifMatch(checkin.version) },
    });
    if (kpi) await invalidateAfterCheckin(queryClient, kpi);
    return updated;
  };
}

export function useDeleteCheckin(kpi: CheckinTarget | undefined) {
  const queryClient = useQueryClient();
  const mutation = useDeleteKpiCheckin();
  return {
    remove: async (checkin: KpiCheckin) => {
      await mutation.mutateAsync({
        kpiId: checkin.kpi_id,
        checkinId: checkin.id,
        headers: { "If-Match": ifMatch(checkin.version) },
      });
      if (kpi) await invalidateAfterCheckin(queryClient, kpi);
    },
    isPending: mutation.isPending,
  };
}

type CheckinSearch = { kpi?: string; checkin?: string; period?: string };

export function useCheckinOverlay() {
  const search = useSearch({ strict: false }) as CheckinSearch;
  const navigate = useNavigate();
  const router = useRouter();
  return {
    kpiId: search.kpi,
    checkin: search.checkin,
    period: search.period,
    open: (params: { kpi?: string; checkin: "new" | "edit"; period?: string }) => {
      void navigate({
        to: ".",
        search: ((prev: CheckinSearch) => ({
          ...prev,
          kpi: params.kpi,
          checkin: params.checkin,
          period: params.period,
        })) as never,
        state: (prev) => ({ ...prev, palemoOverlay: "checkin" }),
        resetScroll: false,
      });
    },
    close: (options?: { force?: boolean }) => {
      if (options?.force) skipNextDiscardGuard();
      if (router.state.location.state.palemoOverlay === "checkin" && window.history.length > 1) {
        router.history.back();
        return;
      }
      void navigate({
        to: ".",
        search: ((prev: CheckinSearch) => ({
          ...prev,
          kpi: undefined,
          checkin: undefined,
          period: undefined,
        })) as never,
        replace: true,
        resetScroll: false,
      });
    },
  };
}
