import { useQueryClient, type QueryClient } from "@tanstack/react-query";

import { ifMatch } from "@/api/client";
import {
  getListDivisionLabelsQueryKey,
  getListDivisionLabelsQueryOptions,
  getListTasksQueryKey,
  useCreateLabel,
  useDeleteLabel,
  useListDivisionLabels,
  useSetTaskLabels,
  useUpdateLabel,
} from "@/api/generated/endpoints/tasks/tasks";
import type { Label } from "@/api/generated/model/label";
import type { LabelColor } from "@/api/generated/model/labelColor";
import type { LabelList } from "@/api/generated/model/labelList";
import type { LabelUpdate } from "@/api/generated/model/labelUpdate";
import type { TaskDetail } from "@/api/generated/model/taskDetail";
import { byLabelName } from "@/features/tasks/labels/label-model";
import { storeTask } from "@/features/tasks/queries";
import { useIdempotentAction } from "@/shared/forms/use-idempotency-key";

export const DIVISION_LABELS_STALE_MS = 60_000;

const TASK_DETAIL_KEY = /^\/api\/v1\/tasks\/[0-9a-f-]{36}$/i;

export function divisionLabelsKey(divisionId: string) {
  return getListDivisionLabelsQueryKey(divisionId);
}

export function divisionLabelsQueryOptions(divisionId: string) {
  return getListDivisionLabelsQueryOptions(divisionId, {
    query: { staleTime: DIVISION_LABELS_STALE_MS, enabled: divisionId !== "" },
  });
}

export function useDivisionLabels(divisionId: string | undefined) {
  return useListDivisionLabels(divisionId ?? "", {
    query: { staleTime: DIVISION_LABELS_STALE_MS, enabled: Boolean(divisionId) },
  });
}

function invalidateTaskLists(queryClient: QueryClient) {
  return queryClient.invalidateQueries({ queryKey: getListTasksQueryKey() });
}

function invalidateTasksShowingLabels(queryClient: QueryClient) {
  return Promise.all([
    invalidateTaskLists(queryClient),
    queryClient.invalidateQueries({
      predicate: (q) => typeof q.queryKey[0] === "string" && TASK_DETAIL_KEY.test(q.queryKey[0]),
    }),
  ]);
}

function updateLabelList(
  queryClient: QueryClient,
  divisionId: string,
  update: (items: Label[]) => Label[],
) {
  queryClient.setQueryData<LabelList>(divisionLabelsKey(divisionId), (prev) =>
    prev ? { ...prev, items: update(prev.items).toSorted(byLabelName) } : prev,
  );
}

export function useSetTaskLabelsAction(task: Pick<TaskDetail, "id">) {
  const queryClient = useQueryClient();
  const mutation = useSetTaskLabels({
    mutation: {
      onSuccess: (updated) => {
        storeTask(queryClient, updated);
        return invalidateTaskLists(queryClient);
      },
    },
  });
  const save = useIdempotentAction((labelIds: string[], key) =>
    mutation.mutateAsync({
      taskId: task.id,
      data: { label_ids: labelIds },
      headers: { "Idempotency-Key": key },
    }),
  );
  return { save, isPending: mutation.isPending };
}

export function useCreateLabelAction(divisionId: string) {
  const queryClient = useQueryClient();
  const mutation = useCreateLabel({
    mutation: {
      onSuccess: (label) => {
        updateLabelList(queryClient, divisionId, (items) => [
          ...items.filter((l) => l.id !== label.id),
          label,
        ]);
        return queryClient.invalidateQueries({ queryKey: divisionLabelsKey(divisionId) });
      },
    },
  });
  const create = useIdempotentAction((data: { name: string; color: LabelColor }, key) =>
    mutation.mutateAsync({ divisionId, data, headers: { "Idempotency-Key": key } }),
  );
  return { create, isPending: mutation.isPending };
}

export function useUpdateLabelAction(divisionId: string) {
  const queryClient = useQueryClient();
  const mutation = useUpdateLabel({
    mutation: {
      onSuccess: (label) => {
        updateLabelList(queryClient, divisionId, (items) =>
          items.map((l) => (l.id === label.id ? label : l)),
        );
        return Promise.all([
          queryClient.invalidateQueries({ queryKey: divisionLabelsKey(divisionId) }),
          invalidateTasksShowingLabels(queryClient),
        ]);
      },
    },
  });
  const update = (label: Pick<Label, "id" | "version">, data: LabelUpdate) =>
    mutation.mutateAsync({
      labelId: label.id,
      data,
      headers: { "If-Match": ifMatch(label.version) },
    });
  return { update, isPending: mutation.isPending };
}

export function useDeleteLabelAction(divisionId: string) {
  const queryClient = useQueryClient();
  const mutation = useDeleteLabel({
    mutation: {
      onSuccess: (_data, { labelId }) => {
        updateLabelList(queryClient, divisionId, (items) => items.filter((l) => l.id !== labelId));
        return Promise.all([
          queryClient.invalidateQueries({ queryKey: divisionLabelsKey(divisionId) }),
          invalidateTasksShowingLabels(queryClient),
        ]);
      },
    },
  });
  const remove = (label: Pick<Label, "id">) => mutation.mutateAsync({ labelId: label.id });
  return { remove, isPending: mutation.isPending };
}
