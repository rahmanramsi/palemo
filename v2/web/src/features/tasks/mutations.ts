import { useQueryClient, type QueryClient } from "@tanstack/react-query";

import { createIdempotencyKey, ifMatch, type ApiError } from "@/api/client";
import {
  createChecklistItem,
  updateChecklistItem,
  useCreateChecklistItem,
  useDeleteChecklistItem,
  useDeleteTask as useDeleteTaskMutation,
  useMoveTask as useMoveTaskMutation,
  useUpdateChecklistItem,
  useUpdateTask,
} from "@/api/generated/endpoints/tasks/tasks";
import type { ChecklistItem } from "@/api/generated/model/checklistItem";
import type { TaskDetail } from "@/api/generated/model/taskDetail";
import type { ChecklistItemUpdate } from "@/api/generated/model/checklistItemUpdate";
import type { Task } from "@/api/generated/model/task";
import type { TaskMove } from "@/api/generated/model/taskMove";
import type { TaskPriority } from "@/api/generated/model/taskPriority";
import type { TaskUpdate } from "@/api/generated/model/taskUpdate";
import { storeTask, taskQueryKey, updateCachedTask } from "@/features/tasks/queries";
import { useIdempotentAction } from "@/shared/forms/use-idempotency-key";
import { invalidateAfterTaskChange } from "@/shared/lib/task-cache";

function withChecklist(task: TaskDetail, checklist: ChecklistItem[]): TaskDetail {
  return {
    ...task,
    checklist,
    checklist_total: checklist.length,
    checklist_done: checklist.filter((i) => i.done).length,
  };
}

export type TaskChanges = {
  title?: string;
  description?: string | null;
  priority?: TaskPriority;
  status?: "todo" | "in_progress";
  assignee_id?: string | null;
  assignee_ids?: string[];
  reviewer_ids?: string[];
  start_date?: string | null;
  due_date?: string | null;
  review_required?: boolean;
};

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
      data: data as TaskUpdate,
      headers: { "If-Match": ifMatch(task.version) },
    });
  return { patch, isPending: mutation.isPending };
}

export function useMoveTask() {
  const queryClient = useQueryClient();
  const mutation = useMoveTaskMutation({
    mutation: {
      onSuccess: (task) => {
        storeTask(queryClient, task);
        return invalidateAfterTaskChange(queryClient, task);
      },
    },
  });
  const move = (task: Pick<TaskDetail | Task, "id">, body: TaskMove): Promise<TaskDetail> =>
    mutation.mutateAsync({
      taskId: task.id,
      data: body,
      headers: { "Idempotency-Key": createIdempotencyKey() },
    });
  return { move, isPending: mutation.isPending };
}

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

const newestItemVersionSeenByThisTab = new Map<string, number>();
const noteItemVersion = (item: ChecklistItem) =>
  newestItemVersionSeenByThisTab.set(
    item.id,
    Math.max(item.version, newestItemVersionSeenByThisTab.get(item.id) ?? 0),
  );
const itemVersion = (item: ChecklistItem) =>
  Math.max(item.version, newestItemVersionSeenByThisTab.get(item.id) ?? 0);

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

export async function restoreChecklistItem(
  queryClient: QueryClient,
  task: TaskDetail,
  item: ChecklistItem,
  keyMadeOncePerDeletedItem: string,
): Promise<void> {
  let restored = await createChecklistItem(
    task.id,
    { title: item.title, position: item.position },
    { "Idempotency-Key": keyMadeOncePerDeletedItem },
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
