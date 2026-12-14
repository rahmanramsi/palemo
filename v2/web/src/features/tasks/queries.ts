import type { QueryClient } from "@tanstack/react-query";

import {
  getGetTaskQueryKey,
  getGetTaskQueryOptions,
  useGetTask,
} from "@/api/generated/endpoints/tasks/tasks";
import type { TaskDetail } from "@/api/generated/model/taskDetail";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A malformed id can never exist: show "not found" without a request. */
export function isTaskId(value: string): boolean {
  return UUID_RE.test(value);
}

/** GET /tasks/{id}: task with checklist and review history (404 also for other tenants). */
export function useTask(taskId: string) {
  return useGetTask(taskId, { query: { enabled: isTaskId(taskId) } });
}

export function taskQueryKey(taskId: string) {
  return getGetTaskQueryKey(taskId);
}

/** Refetch one task (after 412): the latest record with its current version. */
export function fetchLatestTask(queryClient: QueryClient, taskId: string) {
  return queryClient.fetchQuery({ ...getGetTaskQueryOptions(taskId), staleTime: 0 });
}

/** Replace the cached task detail (PATCH responses return the full TaskDetail). */
export function storeTask(queryClient: QueryClient, task: TaskDetail) {
  queryClient.setQueryData(getGetTaskQueryKey(task.id), task);
}

/** Update the cached task in place (checklist changes). No-op when it is not cached. */
export function updateCachedTask(
  queryClient: QueryClient,
  taskId: string,
  update: (task: TaskDetail) => TaskDetail,
) {
  queryClient.setQueryData<TaskDetail>(getGetTaskQueryKey(taskId), (prev) =>
    prev ? update(prev) : prev,
  );
}
