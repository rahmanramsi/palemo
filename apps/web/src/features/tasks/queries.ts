import { queryOptions, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";

import {
  getGetTaskByKeyQueryKey,
  getGetTaskQueryKey,
  getGetTaskQueryOptions,
  getTaskByKey,
  useGetTask,
} from "@/api/generated/endpoints/tasks/tasks";
import type { GetTaskByKeyParams } from "@/api/generated/model/getTaskByKeyParams";
import type { TaskDetail } from "@/api/generated/model/taskDetail";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const TASK_KEY_RE = /^[A-Za-z0-9]{1,10}-[1-9][0-9]{0,15}$/;

export function isTaskId(value: string): boolean {
  return UUID_RE.test(value);
}

export function taskKeyOf(value: string): string | null {
  const key = value.trim();
  return TASK_KEY_RE.test(key) ? key.toUpperCase() : null;
}

export function taskIdFromKeyOptions(queryClient: QueryClient, params: GetTaskByKeyParams) {
  return queryOptions({
    queryKey: getGetTaskByKeyQueryKey(params),
    queryFn: async ({ signal }) => {
      const task = await getTaskByKey(params, { signal });
      storeTask(queryClient, task);
      return task.id;
    },
  });
}

export function useTaskIdFromKey(value: string, divisionId: string | null) {
  const queryClient = useQueryClient();
  const key = isTaskId(value) ? null : taskKeyOf(value);
  const params = { division_id: divisionId ?? "", key: key ?? "" };
  return useQuery({
    ...taskIdFromKeyOptions(queryClient, params),
    enabled: key !== null && divisionId !== null,
  });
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
