import type { QueryClient } from "@tanstack/react-query";

import {
  getGetTaskQueryKey,
  getGetTaskQueryOptions,
  useGetTask,
} from "@/api/generated/endpoints/tasks/tasks";
import type { TaskDetail } from "@/api/generated/model/taskDetail";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isTaskId(value: string): boolean {
  return UUID_RE.test(value);
}

export function useTask(taskId: string) {
  return useGetTask(taskId, { query: { enabled: isTaskId(taskId) } });
}

export function taskQueryKey(taskId: string) {
  return getGetTaskQueryKey(taskId);
}

export function fetchLatestTask(queryClient: QueryClient, taskId: string) {
  return queryClient.fetchQuery({ ...getGetTaskQueryOptions(taskId), staleTime: 0 });
}

export function storeTask(queryClient: QueryClient, task: TaskDetail) {
  queryClient.setQueryData(getGetTaskQueryKey(task.id), task);
}

export function updateCachedTask(
  queryClient: QueryClient,
  taskId: string,
  update: (task: TaskDetail) => TaskDetail,
) {
  queryClient.setQueryData<TaskDetail>(getGetTaskQueryKey(taskId), (prev) =>
    prev ? update(prev) : prev,
  );
}
