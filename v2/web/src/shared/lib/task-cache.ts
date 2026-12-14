// Cache refresh after a task changes (create, edit, status, checklist, delete). Shared because
// task mutations happen on several screens (My work, task detail, KPI and project task lists,
// reviews) and every one of them must refresh the same lists and parent progress.
import type { QueryClient } from "@tanstack/react-query";

import {
  getGetKpiQueryKey,
  getListObjectiveKpisQueryKey,
} from "@/api/generated/endpoints/kpis/kpis";
import { getListMyTasksQueryKey } from "@/api/generated/endpoints/me/me";
import {
  getGetObjectiveQueryKey,
  getListObjectivesQueryKey,
} from "@/api/generated/endpoints/objectives/objectives";
import {
  getGetProjectQueryKey,
  getListProjectsQueryKey,
} from "@/api/generated/endpoints/projects/projects";
import { getListTasksQueryKey } from "@/api/generated/endpoints/tasks/tasks";

export type TaskParentRef = {
  kpi_id: string | null;
  project_id: string | null;
  context?: { objective_id: string | null } | undefined;
};

/**
 * Invalidate every task list (all filters/pages) and the progress of the task's parents: the KPI
 * (actual from tasks, Q12), its objective and the objectives list, or the project and the projects
 * list. Detail queries of the task itself are updated by the caller.
 */
export function invalidateAfterTaskChange(
  queryClient: QueryClient,
  task: TaskParentRef | undefined,
): Promise<unknown> {
  const keys: (readonly unknown[])[] = [getListMyTasksQueryKey(), getListTasksQueryKey()];
  if (task?.kpi_id) {
    keys.push(getGetKpiQueryKey(task.kpi_id), getListObjectivesQueryKey());
    const objectiveId = task.context?.objective_id;
    if (objectiveId) {
      keys.push(getGetObjectiveQueryKey(objectiveId), getListObjectiveKpisQueryKey(objectiveId));
    }
  }
  if (task?.project_id) {
    keys.push(getGetProjectQueryKey(task.project_id), getListProjectsQueryKey());
  }
  return Promise.all(keys.map((queryKey) => queryClient.invalidateQueries({ queryKey })));
}
