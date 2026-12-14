import { useQueryClient, type QueryClient } from "@tanstack/react-query";

import { ifMatch, type ApiError } from "@/api/client";
import {
  createChecklistItem,
  updateChecklistItem,
  useCreateChecklistItem,
  useDeleteChecklistItem,
  useDeleteTask as useDeleteTaskMutation,
  useUpdateChecklistItem,
  useUpdateTask,
} from "@/api/generated/endpoints/tasks/tasks";
import type { ChecklistItem } from "@/api/generated/model/checklistItem";
import type { TaskDetail } from "@/api/generated/model/taskDetail";
import type { ChecklistItemUpdate } from "@/api/generated/model/checklistItemUpdate";
import type { TaskPriority } from "@/api/generated/model/taskPriority";
import type { TaskUpdate } from "@/api/generated/model/taskUpdate";
import { storeTask, taskQueryKey, updateCachedTask } from "@/features/tasks/queries";
import { useIdempotentAction } from "@/shared/forms/use-idempotency-key";
import { invalidateAfterTaskChange } from "@/shared/lib/task-cache";

/** Recount the checklist summary fields after the items changed. */
function withChecklist(task: TaskDetail, checklist: ChecklistItem[]): TaskDetail {
  return {
    ...task,
    checklist,
    checklist_total: checklist.length,
    checklist_done: checklist.filter((i) => i.done).length,
  };
}

/** Fields a screen may change; collected field by field, sent only when at least one is set. */
export type TaskChanges = {
  title?: string;
  description?: string | null;
  priority?: TaskPriority;
  status?: "todo" | "in_progress";
  assignee_id?: string | null;
  start_date?: string | null;
  due_date?: string | null;
};

/**
 * PATCH /tasks/{id} with `If-Match` from the task version. 412 means someone else changed the task:
 * the form offers "Load latest version" (fetchLatestTask) and retries with the new version.
 */
export function usePatchTask() {
  const queryClient = useQueryClient();
  const mutation = useUpdateTask({
    mutation: {
      onSuccess: (task) => {
        storeTask(queryClient, task);
        return invalidateAfterTaskChange(queryClient, task);
      },
    },
  });
  const patch = (task: Pick<TaskDetail, "id" | "version">, data: TaskChanges) =>
    mutation.mutateAsync({
      taskId: task.id,
      // Callers send at least one field (TaskUpdate has minProperties: 1).
      data: data as TaskUpdate,
      headers: { "If-Match": ifMatch(task.version) },
    });
  return { patch, isPending: mutation.isPending };
}

/** DELETE /tasks/{id} (soft delete) with If-Match. 409 task_in_review while a review is pending. */
export function useDeleteTask() {
  const queryClient = useQueryClient();
  const mutation = useDeleteTaskMutation();
  const remove = async (task: TaskDetail) => {
    await mutation.mutateAsync({
      taskId: task.id,
      headers: { "If-Match": ifMatch(task.version) },
    });
    queryClient.removeQueries({ queryKey: taskQueryKey(task.id), exact: true });
    void invalidateAfterTaskChange(queryClient, task);
  };
  return { remove, isPending: mutation.isPending, error: mutation.error, reset: mutation.reset };
}

/** POST /tasks/{id}/checklist with an Idempotency-Key (retries of the same title reuse it). */
export function useAddChecklistItem(task: TaskDetail) {
  const queryClient = useQueryClient();
  const mutation = useCreateChecklistItem({
    mutation: {
      onSuccess: (item) => {
        updateCachedTask(queryClient, task.id, (prev) =>
          withChecklist(prev, [...prev.checklist.filter((i) => i.id !== item.id), item]),
        );
        return invalidateAfterTaskChange(queryClient, task);
      },
    },
  });
  const add = useIdempotentAction((title: string, key) =>
    mutation.mutateAsync({
      taskId: task.id,
      data: { title },
      headers: { "Idempotency-Key": key },
    }),
  );
  return { add, isPending: mutation.isPending };
}

type ItemPatch = { item: ChecklistItem; data: { title?: string; done?: boolean } };

// Newest version this tab has received per checklist item (ids are UUIDs). A task refetch that
// started before our own PATCH committed can put an older version back in the cache; If-Match
// uses the newer of the two, so quick toggles never conflict with themselves (F-r5-036).
const knownItemVersions = new Map<string, number>();
const noteItemVersion = (item: ChecklistItem) =>
  knownItemVersions.set(item.id, Math.max(item.version, knownItemVersions.get(item.id) ?? 0));
const itemVersion = (item: ChecklistItem) =>
  Math.max(item.version, knownItemVersions.get(item.id) ?? 0);

/**
 * PATCH /tasks/{id}/checklist/{item_id} with the item's `If-Match`. One hook per checklist row, so
 * each row knows its own pending state. Ticking is optimistic (UX §7.2): the cached item changes at
 * once; on failure only that item is restored, so other rows' pending changes are kept.
 */
export function usePatchChecklistItem(task: TaskDetail) {
  const queryClient = useQueryClient();
  const taskId = task.id;
  const replaceItem = (itemId: string, next: (item: ChecklistItem) => ChecklistItem) =>
    updateCachedTask(queryClient, taskId, (prev) =>
      withChecklist(
        prev,
        prev.checklist.map((i) => (i.id === itemId ? next(i) : i)),
      ),
    );
  const mutation = useUpdateChecklistItem<ApiError, { previous: ChecklistItem | undefined }>({
    mutation: {
      onMutate: async ({ itemId, data }) => {
        await queryClient.cancelQueries({ queryKey: taskQueryKey(taskId), exact: true });
        const cached = queryClient.getQueryData<TaskDetail>(taskQueryKey(taskId));
        const previous = cached?.checklist.find((i) => i.id === itemId);
        replaceItem(itemId, (i) => ({ ...i, ...data }));
        return { previous };
      },
      onError: (_error, { itemId }, context) => {
        const previous = context?.previous;
        if (previous) replaceItem(itemId, () => previous);
      },
      onSuccess: (item) => {
        noteItemVersion(item);
        replaceItem(item.id, () => item);
        return invalidateAfterTaskChange(queryClient, task);
      },
    },
  });
  const patch = ({ item, data }: ItemPatch) =>
    mutation.mutateAsync({
      taskId,
      itemId: item.id,
      data: data as ChecklistItemUpdate,
      headers: { "If-Match": ifMatch(itemVersion(item)) },
    });
  return { patch, isPending: mutation.isPending };
}

/** DELETE /tasks/{id}/checklist/{item_id} with the item's If-Match. */
export function useDeleteChecklistItemAction(task: TaskDetail) {
  const queryClient = useQueryClient();
  const mutation = useDeleteChecklistItem({
    mutation: {
      onSuccess: (_data, { itemId }) => {
        updateCachedTask(queryClient, task.id, (prev) =>
          withChecklist(
            prev,
            prev.checklist.filter((i) => i.id !== itemId),
          ),
        );
        return invalidateAfterTaskChange(queryClient, task);
      },
    },
  });
  const remove = (item: ChecklistItem) =>
    mutation.mutateAsync({
      taskId: task.id,
      itemId: item.id,
      headers: { "If-Match": ifMatch(itemVersion(item)) },
    });
  return { remove, isPending: mutation.isPending };
}

/**
 * "Undo" of a checklist delete (W-27, F-r4-015): the contract has no restore, so the item is added
 * again with its title and position (POST, own Idempotency-Key) and ticked again when it was done.
 * Hook-free: the toast action runs after the deleted row has unmounted.
 */
export async function restoreChecklistItem(
  queryClient: QueryClient,
  task: TaskDetail,
  item: ChecklistItem,
  // One key per deleted item, made when the Undo toast is created: a repeated Undo resends the
  // same key, so the server replays the first create instead of adding a duplicate.
  idempotencyKey: string,
): Promise<void> {
  let restored = await createChecklistItem(
    task.id,
    { title: item.title, position: item.position },
    { "Idempotency-Key": idempotencyKey },
  );
  if (item.done) {
    restored = await updateChecklistItem(
      task.id,
      restored.id,
      { done: true },
      { "If-Match": ifMatch(restored.version) },
    );
  }
  updateCachedTask(queryClient, task.id, (prev) =>
    withChecklist(
      prev,
      [...prev.checklist.filter((i) => i.id !== restored.id), restored].toSorted(
        (a, b) => a.position - b.position,
      ),
    ),
  );
  await invalidateAfterTaskChange(queryClient, task);
}
