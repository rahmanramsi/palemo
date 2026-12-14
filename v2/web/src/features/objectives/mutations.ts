import { useQueryClient } from "@tanstack/react-query";

import { ifMatch } from "@/api/client";
import {
  useCreateKpi as useCreateKpiMutation,
  useDeleteKpi as useDeleteKpiMutation,
  useSetObjectiveKpiWeights,
  useUpdateKpi as useUpdateKpiMutation,
} from "@/api/generated/endpoints/kpis/kpis";
import {
  useCreateObjective as useCreateObjectiveMutation,
  useDeleteObjective as useDeleteObjectiveMutation,
  useSetObjectivePeople,
  useUpdateObjective as useUpdateObjectiveMutation,
} from "@/api/generated/endpoints/objectives/objectives";
import {
  getGetDivisionQueryKey,
  getListDivisionsQueryKey,
  useUpdateDivision as useUpdateDivisionMutation,
} from "@/api/generated/endpoints/organization/organization";
import type { DivisionUpdate } from "@/api/generated/model/divisionUpdate";
import type { KpiCreate } from "@/api/generated/model/kpiCreate";
import type { KpiUpdate } from "@/api/generated/model/kpiUpdate";
import type { KpiWeightInput } from "@/api/generated/model/kpiWeightInput";
import type { ObjectiveCreate } from "@/api/generated/model/objectiveCreate";
import type { ObjectiveUpdate } from "@/api/generated/model/objectiveUpdate";
import type { PersonAssignmentInput } from "@/api/generated/model/personAssignmentInput";
import {
  invalidateMissionDependents,
  invalidateObjectiveTree,
  removeObjective,
  storeKpi,
  storeObjective,
} from "@/features/objectives/queries";
import { useIdempotentAction } from "@/shared/forms/use-idempotency-key";

type Versioned = { id: string; version: number };

/**
 * PATCH /divisions/{id} (vision, `missions`) with If-Match: supervisor of the division, manager,
 * admin. A new mission list renumbers or archives missions, so objectives and summaries refetch.
 */
export function useUpdateDivisionStatement() {
  const queryClient = useQueryClient();
  const mutation = useUpdateDivisionMutation({
    mutation: {
      onSuccess: (division, vars) => {
        queryClient.setQueryData(getGetDivisionQueryKey(division.id), division);
        return Promise.all([
          queryClient.invalidateQueries({ queryKey: getListDivisionsQueryKey() }),
          vars.data.missions !== undefined ? invalidateMissionDependents(queryClient) : null,
        ]);
      },
    },
  });
  return (division: Versioned, data: DivisionUpdate) =>
    mutation.mutateAsync({
      divisionId: division.id,
      data,
      headers: { "If-Match": ifMatch(division.version) },
    });
}

/** POST /objectives with an Idempotency-Key tied to the payload. */
export function useCreateObjective() {
  const queryClient = useQueryClient();
  const mutation = useCreateObjectiveMutation({
    mutation: { onSuccess: (objective) => storeObjective(queryClient, objective) },
  });
  return useIdempotentAction((data: ObjectiveCreate, key) =>
    mutation.mutateAsync({ data, headers: { "Idempotency-Key": key } }),
  );
}

/** PATCH /objectives/{id} with If-Match from the objective version. */
export function useUpdateObjective() {
  const queryClient = useQueryClient();
  const mutation = useUpdateObjectiveMutation({
    mutation: { onSuccess: (objective) => storeObjective(queryClient, objective) },
  });
  return (objective: Versioned, data: ObjectiveUpdate) =>
    mutation.mutateAsync({
      objectiveId: objective.id,
      data,
      headers: { "If-Match": ifMatch(objective.version) },
    });
}

/** DELETE /objectives/{id} (409 `objective_has_kpis` while KPIs exist). */
export function useDeleteObjective() {
  const queryClient = useQueryClient();
  const mutation = useDeleteObjectiveMutation({
    mutation: { onSuccess: (_, vars) => removeObjective(queryClient, vars.objectiveId) },
  });
  return {
    remove: (objective: Versioned) =>
      mutation.mutateAsync({
        objectiveId: objective.id,
        headers: { "If-Match": ifMatch(objective.version) },
      }),
    isPending: mutation.isPending,
  };
}

/** PUT /objectives/{id}/people (complete set of members and reviewers) with If-Match. */
export function useSaveObjectivePeople() {
  const queryClient = useQueryClient();
  const mutation = useSetObjectivePeople({
    mutation: { onSuccess: (objective) => storeObjective(queryClient, objective) },
  });
  return {
    save: (objective: Versioned, people: PersonAssignmentInput[]) =>
      mutation.mutateAsync({
        objectiveId: objective.id,
        data: { people },
        headers: { "If-Match": ifMatch(objective.version) },
      }),
    isPending: mutation.isPending,
  };
}

/** PUT /objectives/{id}/kpi-weights: every KPI at once, total 100 (Q8), If-Match = objective. */
export function useSaveKpiWeights() {
  const queryClient = useQueryClient();
  const mutation = useSetObjectiveKpiWeights({
    mutation: {
      onSuccess: async (objective) => {
        await Promise.all([
          storeObjective(queryClient, objective),
          invalidateObjectiveTree(queryClient, objective.id),
        ]);
      },
    },
  });
  return {
    save: (objective: Versioned, weights: KpiWeightInput[]) =>
      mutation.mutateAsync({
        objectiveId: objective.id,
        data: { weights },
        headers: { "If-Match": ifMatch(objective.version) },
      }),
    isPending: mutation.isPending,
  };
}

/** POST /objectives/{id}/kpis (resets weights to an equal split on the server). */
export function useCreateKpi(objectiveId: string) {
  const queryClient = useQueryClient();
  const mutation = useCreateKpiMutation({
    mutation: { onSuccess: (kpi) => storeKpi(queryClient, kpi) },
  });
  return useIdempotentAction((data: KpiCreate, key) =>
    mutation.mutateAsync({ objectiveId, data, headers: { "Idempotency-Key": key } }),
  );
}

/**
 * PATCH /kpis/{id} with If-Match (editors: all fields; PIC: `actual` only). A PATCH without a real
 * change answers 200 with the unchanged KPI (same version/ETag, no audit): that is a success like
 * any other, never a conflict; only 412 means someone else changed it.
 */
export function useUpdateKpi() {
  const queryClient = useQueryClient();
  const mutation = useUpdateKpiMutation({
    mutation: { onSuccess: (kpi) => storeKpi(queryClient, kpi) },
  });
  return (kpi: Versioned, data: KpiUpdate) =>
    mutation.mutateAsync({ kpiId: kpi.id, data, headers: { "If-Match": ifMatch(kpi.version) } });
}

/** DELETE /kpis/{id} (409 `kpi_has_tasks`); remaining weights are reset to an equal split. */
export function useDeleteKpi(objectiveId: string) {
  const queryClient = useQueryClient();
  const mutation = useDeleteKpiMutation({
    mutation: { onSuccess: () => invalidateObjectiveTree(queryClient, objectiveId) },
  });
  return {
    remove: (kpi: Versioned) =>
      mutation.mutateAsync({ kpiId: kpi.id, headers: { "If-Match": ifMatch(kpi.version) } }),
    isPending: mutation.isPending,
  };
}
