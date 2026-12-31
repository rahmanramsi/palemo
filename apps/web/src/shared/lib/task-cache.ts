import type { QueryClient } from "@tanstack/react-query";

import {
  getGetKpiQueryKey,
  getListObjectiveKpisQueryKey,
} from "@/api/generated/endpoints/kpis/kpis";
import {
  getGetGoalTreeQueryKey,
  getGetObjectiveQueryKey,
  getListObjectivesQueryKey,
} from "@/api/generated/endpoints/objectives/objectives";
import {
  getGetProjectQueryKey,
  getListProjectsQueryKey,
} from "@/api/generated/endpoints/projects/projects";
import { getGetTaskQueryKey, getListTasksQueryKey } from "@/api/generated/endpoints/tasks/tasks";
import { refreshScoresInBackground } from "@/shared/lib/score-cache";

export type TaskParentRef = {
  kpi_id: string | null;
  project_id: string | null;
  parent_task_id?: string | null;
  context?: { objective_id: string | null } | undefined;
};

export function invalidateAfterTaskChange(
  queryClient: QueryClient,
  task: TaskParentRef | undefined,
  skip?: (queryKey: readonly unknown[]) => boolean,
): Promise<unknown> {
  const keys: (readonly unknown[])[] = [getListTasksQueryKey()];
  if (task?.kpi_id) {
    keys.push(
      getGetKpiQueryKey(task.kpi_id),
      getListObjectivesQueryKey(),
      getGetGoalTreeQueryKey(),
    );
    const objectiveId = task.context?.objective_id;
    if (objectiveId) {
      keys.push(getGetObjectiveQueryKey(objectiveId), getListObjectiveKpisQueryKey(objectiveId));
    }
  }
  if (task?.parent_task_id) keys.push(getGetTaskQueryKey(task.parent_task_id));
  if (task?.project_id) {
    keys.push(getGetProjectQueryKey(task.project_id), getListProjectsQueryKey());
  }
  refreshScoresInBackground(queryClient);
  return Promise.all(
    keys.map((queryKey) =>
      queryClient.invalidateQueries(
        skip ? { queryKey, predicate: (query) => !skip(query.queryKey) } : { queryKey },
      ),
    ),
  );
}
