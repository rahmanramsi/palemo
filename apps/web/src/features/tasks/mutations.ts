import { useQueryClient, type QueryClient } from "@tanstack/react-query";

import { createIdempotencyKey, ifMatch } from "@/api/client";
import {
  useDeleteTask as useDeleteTaskMutation,
  useMoveTask as useMoveTaskMutation,
  useUpdateTask,
} from "@/api/generated/endpoints/tasks/tasks";
import type { TaskDetail } from "@/api/generated/model/taskDetail";
import type { Task } from "@/api/generated/model/task";
import type { TaskMove } from "@/api/generated/model/taskMove";
import type { TaskPriority } from "@/api/generated/model/taskPriority";
import type { TaskUpdate } from "@/api/generated/model/taskUpdate";
import { removeFromBoards } from "@/features/tasks/board/board-cache";
import { forgetCard } from "@/features/tasks/board/board-memory";
import { settlePendingText } from "@/features/tasks/description/pending-text";
import { storeTask, taskQueryKey } from "@/features/tasks/queries";
import { invalidateAfterTaskChange, type TaskParentRef } from "@/shared/lib/task-cache";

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
  parent_task_id?: string | null;
  project_id?: string | null;
  kpi_id?: string | null;
  undo_context_change?: boolean;
};

export const directSaveKey = (taskId: string) => ["task-direct-save", taskId] as const;

export function whileTaskSaving(
  queryClient: QueryClient,
  taskId: string,
  save: () => Promise<unknown>,
): Promise<unknown> {
  return queryClient
    .getMutationCache()
    .build(queryClient, { mutationKey: directSaveKey(taskId), mutationFn: save })
    .execute(undefined);
}

export function invalidateAfterContextChange(
  queryClient: QueryClient,
  before: TaskParentRef,
  after: TaskDetail,
): Promise<unknown> {
  if (before.kpi_id === after.kpi_id && before.project_id === after.project_id) {
    return Promise.resolve();
  }
  return Promise.all([
    invalidateAfterTaskChange(queryClient, before),
    queryClient.invalidateQueries({
      predicate: ({ state }) =>
        (state.data as Partial<TaskDetail> | undefined)?.parent_task_id === after.id,
    }),
  ]);
}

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
  const patch = async (task: Pick<TaskDetail, "id" | "version">, data: TaskChanges) => {
    const version = await settlePendingText(task.id, task.version);
    return mutation.mutateAsync({
      taskId: task.id,
      data: data as TaskUpdate,
      headers: { "If-Match": ifMatch(version) },
    });
  };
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
  const move = async (
    task: Pick<TaskDetail | Task, "id" | "version">,
    body: TaskMove,
  ): Promise<TaskDetail> => {
    await settlePendingText(task.id, task.version);
    return mutation.mutateAsync({
      taskId: task.id,
      data: body,
      headers: { "Idempotency-Key": createIdempotencyKey() },
    });
  };
  return { move, isPending: mutation.isPending };
}

export function useDeleteTask() {
  const queryClient = useQueryClient();
  const mutation = useDeleteTaskMutation();
  const remove = async (task: TaskDetail) => {
    const version = await settlePendingText(task.id, task.version);
    await mutation.mutateAsync({
      taskId: task.id,
      headers: { "If-Match": ifMatch(version) },
    });
    queryClient.removeQueries({ queryKey: taskQueryKey(task.id), exact: true });
    removeFromBoards(queryClient, task.id);
    forgetCard(task.id);
    void invalidateAfterTaskChange(queryClient, task);
  };
  return { remove, isPending: mutation.isPending, error: mutation.error, reset: mutation.reset };
}
