import { keepPreviousData, type QueryClient } from "@tanstack/react-query";
import { getRouteApi } from "@tanstack/react-router";

import {
  getGetProjectQueryKey,
  getGetProjectQueryOptions,
  getListProjectsQueryKey,
  useGetProject,
  useListProjects,
} from "@/api/generated/endpoints/projects/projects";
import { getListTasksQueryKey, useListTasks } from "@/api/generated/endpoints/tasks/tasks";
import type { ListTasksParams } from "@/api/generated/model/listTasksParams";
import type { ListProjectsParams } from "@/api/generated/model/listProjectsParams";
import type { ProjectCompactList } from "@/api/generated/model/projectCompactList";
import type { ProjectList } from "@/api/generated/model/projectList";
import type { ProjectDetail } from "@/api/generated/model/projectDetail";
import type { TaskStatus } from "@/api/generated/model/taskStatus";
import {
  hasTaskFilters,
  taskFilterParams,
  type TaskFilters,
  type TaskSort,
} from "@/features/tasks/filters/filter-model";
import { useActiveDivisionId } from "@/app/active-division";
import { refreshScoresInBackground } from "@/shared/lib/score-cache";
import type { PageSize } from "@/shared/lib/search";

export const projectsRoute = getRouteApi("/_app/projects/");
export const projectRoute = getRouteApi("/_app/projects/$projectId");

export function useProjectsList() {
  const search = projectsRoute.useSearch();
  const activeId = useActiveDivisionId();
  const divisionId = search.division ?? activeId ?? "";
  const params: ListProjectsParams = {
    division_id: divisionId,
    limit: search.limit,
    ...(search.cursor ? { cursor: search.cursor } : {}),
    ...(search.status ? { status: [search.status] } : {}),
    ...(search.risk ? { risk: search.risk } : {}),
    ...(search.q ? { q: search.q } : {}),
  };
  const query = useListProjects(params, {
    query: {
      placeholderData: keepPreviousData,
      enabled: Boolean(divisionId),
      select: fullProjectList,
    },
  });
  return { search, query, divisionId };
}

function fullProjectList(data: ProjectList | ProjectCompactList): ProjectList {
  if (data.fields !== "full") throw new Error("Unexpected compact project list");
  return data;
}

export function useProject(projectId: string) {
  return useGetProject(projectId);
}

type ProjectTasksSearch = TaskFilters & {
  cursor?: string | undefined;
  limit: PageSize;
  tasks?: "all" | undefined;
  status?: TaskStatus | undefined;
  sort?: TaskSort | undefined;
};

export const PROJECT_TASKS_PREVIEW = 10;

export function isProjectTasksPreview(search: ProjectTasksSearch): boolean {
  return (
    search.tasks !== "all" &&
    !search.cursor &&
    !search.status &&
    !search.sort &&
    !hasTaskFilters(search)
  );
}

function projectTasksParams(
  divisionId: string,
  projectId: string,
  search: ProjectTasksSearch,
): ListTasksParams {
  return {
    division_id: divisionId,
    project_id: projectId,
    limit: isProjectTasksPreview(search) ? PROJECT_TASKS_PREVIEW : search.limit,
    ...(search.cursor ? { cursor: search.cursor } : {}),
    ...taskFilterParams({ q: search.q, due: search.due, pic: search.pic, label: search.label }),
    ...(search.status ? { status: [search.status] } : {}),
    ...(search.sort ? { sort: search.sort } : {}),
  };
}

export function useProjectTasks(
  divisionId: string,
  projectId: string,
  search: ProjectTasksSearch,
  enabled = true,
) {
  return useListTasks(projectTasksParams(divisionId, projectId, search), {
    query: { placeholderData: keepPreviousData, enabled },
  });
}

export function invalidateProjectLists(queryClient: QueryClient) {
  return queryClient.invalidateQueries({ queryKey: getListProjectsQueryKey() });
}

export function storeProject(queryClient: QueryClient, project: ProjectDetail) {
  queryClient.setQueryData(getGetProjectQueryKey(project.id), project);
  refreshScoresInBackground(queryClient);
  return invalidateProjectLists(queryClient);
}

export function fetchLatestProject(queryClient: QueryClient, projectId: string) {
  return queryClient.fetchQuery({ ...getGetProjectQueryOptions(projectId), staleTime: 0 });
}

export function invalidateTaskLists(queryClient: QueryClient) {
  return queryClient.invalidateQueries({ queryKey: getListTasksQueryKey() });
}
