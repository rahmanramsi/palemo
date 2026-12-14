// KPI check-ins (contract-web.md §B; owner: B "KPI core"). `invalidateAfterCheckin` is part of the
// contract (other areas rely on its key set); the mutation hooks are B's to implement.
//
// Endpoints: GET/POST /kpis/{kpi_id}/checkins (POST = upsert by `period_start`, Idempotency-Key,
// 201 created / 200 replaced), PATCH/DELETE /kpis/{kpi_id}/checkins/{checkin_id} (If-Match =
// the check-in's `version`; 428 without, 412 stale). Every write bumps the KPI `version`.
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

/**
 * After any check-in write (create, replace, edit, delete). Refetches:
 * - the KPI (`GET /kpis/{id}`: actual, achievement, periods, needs_checkin, version) and its
 *   check-in list;
 * - every `GET /kpis` list (prefix `/api/v1/kpis`: My work "KPIs to update", Division › KPIs in
 *   both views) — so list queries MUST use the generated `getListKpisQueryKey(params)` key (or a
 *   key that starts with it, e.g. `[...getListKpisQueryKey(p), "infinite"]`);
 * - the objective tree (detail, its KPI list, objective lists, mission summaries);
 * - the dashboard overview and this division's dashboard (`kpis_needing_checkin`);
 * - the objective's activity.
 */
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

// ---------------------------------------------------------------------------------------------
// Mutations (used by the check-in dialog and KPI detail only).

/**
 * POST /kpis/{id}/checkins (upsert by `period_start`) with an Idempotency-Key tied to the payload:
 * a retry with the same input reuses the key; a new value or period gets a new one.
 */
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

/** PATCH /kpis/{id}/checkins/{checkin_id} with If-Match = the check-in's version (412 when stale). */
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

/** DELETE /kpis/{id}/checkins/{checkin_id} with If-Match (412 when stale). */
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

// ---------------------------------------------------------------------------------------------
// URL state of the dialog (UX §8.2, contract-web.md §B2): `checkin` (new | edit | all) with `kpi`
// (Objective detail, My work) and/or `period` (KPI detail). Opening pushes a history entry (Back
// closes); closing removes all three params together.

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
