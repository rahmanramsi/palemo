import { useQueryClient } from "@tanstack/react-query";

import { ifMatch } from "@/api/client";
import {
  getGetKpiQueryKey,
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
  invalidateGoalTree,
  invalidateMissionDependents,
  invalidateObjectiveTree,
  removeObjective,
  storeKpi,
  storeObjective,
} from "@/features/objectives/queries";
import { useIdempotentAction } from "@/shared/forms/use-idempotency-key";

type Versioned = { id: string; version: number };

export function useUpdateDivisionStatement() {
  const queryClient = useQueryClient();
  const mutation = useUpdateDivisionMutation({
    mutation: {
      onSuccess: (division, vars) => {
        queryClient.setQueryData(getGetDivisionQueryKey(division.id), division);
        return Promise.all([
          queryClient.invalidateQueries({ queryKey: getListDivisionsQueryKey() }),
          vars.data.missions !== undefined
            ? invalidateMissionDependents(queryClient)
            : invalidateGoalTree(queryClient),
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

export function useCreateObjective() {
  const queryClient = useQueryClient();
  const mutation = useCreateObjectiveMutation({
    mutation: { onSuccess: (objective) => storeObjective(queryClient, objective) },
  });
  return useIdempotentAction((data: ObjectiveCreate, key) =>
    mutation.mutateAsync({ data, headers: { "Idempotency-Key": key } }),
  );
}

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

export function useCreateKpi(objectiveId: string) {
  const queryClient = useQueryClient();
  const mutation = useCreateKpiMutation({
    mutation: { onSuccess: (kpi) => storeKpi(queryClient, kpi) },
  });
  return useIdempotentAction((data: KpiCreate, key) =>
    mutation.mutateAsync({ objectiveId, data, headers: { "Idempotency-Key": key } }),
  );
}

export function useUpdateKpi() {
  const queryClient = useQueryClient();
  const mutation = useUpdateKpiMutation({
    mutation: { onSuccess: (kpi) => storeKpi(queryClient, kpi) },
  });
  return (kpi: Versioned, data: KpiUpdate) =>
    mutation.mutateAsync({ kpiId: kpi.id, data, headers: { "If-Match": ifMatch(kpi.version) } });
}

export function useDeleteKpi(objectiveId: string) {
  const queryClient = useQueryClient();
  const mutation = useDeleteKpiMutation({
    mutation: { onSuccess: () => invalidateObjectiveTree(queryClient, objectiveId) },
  });
  return {
    remove: (kpi: Versioned) =>
      mutation.mutateAsync({ kpiId: kpi.id, headers: { "If-Match": ifMatch(kpi.version) } }),
    forget: (kpiId: string) =>
      queryClient.removeQueries({ queryKey: getGetKpiQueryKey(kpiId), exact: true }),
    isPending: mutation.isPending,
  };
}
