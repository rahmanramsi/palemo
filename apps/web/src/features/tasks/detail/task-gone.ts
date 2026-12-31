import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createContext, useContext } from "react";

import { isApiError } from "@/api/client";
import type { TaskDetail } from "@/api/generated/model/taskDetail";
import { meQueryOptions, useSession } from "@/app/session";
import { goneReason, type GoneTask } from "@/features/tasks/detail/task-gone-model";

export function useGoneTask(task: TaskDetail | undefined, error: unknown): GoneTask | null {
  const queryClient = useQueryClient();
  const { me } = useSession();
  const status = task && isApiError(error) ? error.status : null;
  const missing = status === 404;
  const viewer = useQuery({
    queryKey: ["gone-task-viewer", task?.id],
    queryFn: async () => {
      await queryClient.fetchQuery({ ...meQueryOptions, staleTime: 0 });
      return true;
    },
    enabled: missing,
    staleTime: 0,
    gcTime: 0,
  });
  if (!task) return null;
  return goneReason({
    status,
    viewer: viewer.isSuccess ? me : null,
    viewerFailed: viewer.isError,
    divisionId: task.division_id,
  });
}

export const TaskDeletedContext = createContext(false);

export function useTaskDeleted(): boolean {
  return useContext(TaskDeletedContext);
}
