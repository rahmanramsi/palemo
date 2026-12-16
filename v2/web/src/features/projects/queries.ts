import {
  keepPreviousData,
  usePrefetchQuery,
  type QueryClient,
  type skipToken,
} from "@tanstack/react-query";
import { getRouteApi } from "@tanstack/react-router";

import {
  getGetProjectQueryKey,
  getGetProjectQueryOptions,
  getListProjectsQueryKey,
  useGetProject,
  useGetProjectTemplate,
  useListProjects,
  useListProjectTemplates,
} from "@/api/generated/endpoints/projects/projects";
import {
  getListTasksQueryKey,
  getListTasksQueryOptions,
  useListTasks,
} from "@/api/generated/endpoints/tasks/tasks";
import type { ListTasksParams } from "@/api/generated/model/listTasksParams";
import type { ListProjectsParams } from "@/api/generated/model/listProjectsParams";
import type { ProjectDetail } from "@/api/generated/model/projectDetail";
import type { TaskStatus } from "@/api/generated/model/taskStatus";
import {
  hasTaskFilters,
  taskFilterParams,
  type TaskFilters,
  type TaskSort,
} from "@/features/tasks/filters/filter-model";
import type { PageSize } from "@/shared/lib/search";

export const projectsRoute = getRouteApi("/_app/projects/");
export const projectRoute = getRouteApi("/_app/projects/$projectId");
export const newProjectRoute = getRouteApi("/_app/projects/new");

export function useProjectsList() {
  const search = projectsRoute.useSearch();
  const params: ListProjectsParams = {
    limit: search.limit,
    ...(search.cursor ? { cursor: search.cursor } : {}),
    ...(search.status ? { status: search.status } : {}),
    ...(search.risk ? { risk: search.risk } : {}),
    ...(search.division_id ? { division_id: search.division_id } : {}),
    ...(search.q ? { q: search.q } : {}),
  };
  const query = useListProjects(params, { query: { placeholderData: keepPreviousData } });
  return { search, query };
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

function projectTasksParams(projectId: string, search: ProjectTasksSearch): ListTasksParams {
  return {
    project_id: projectId,
    limit: isProjectTasksPreview(search) ? PROJECT_TASKS_PREVIEW : search.limit,
    ...(search.cursor ? { cursor: search.cursor } : {}),
    ...taskFilterParams({ q: search.q, due: search.due, pic: search.pic, label: search.label }),
    ...(search.status ? { status: search.status } : {}),
    ...(search.sort ? { sort: search.sort } : {}),
  };
}

export function useProjectTasks(projectId: string, search: ProjectTasksSearch, enabled = true) {
  return useListTasks(projectTasksParams(projectId, search), {
    query: { placeholderData: keepPreviousData, enabled },
  });
}

export function usePrefetchProjectTasks(projectId: string, search: ProjectTasksSearch) {
  const { queryKey, queryFn } = getListTasksQueryOptions(projectTasksParams(projectId, search));
  usePrefetchQuery({ queryKey, queryFn: queryFn as Exclude<typeof queryFn, typeof skipToken> });
}

export function useTemplateSearch(q: string, enabled: boolean, limit: number) {
  return useListProjectTemplates(
    { limit, ...(q ? { q } : {}) },
    { query: { enabled, staleTime: 5 * 60_000, placeholderData: keepPreviousData } },
  );
}

export function useTemplate(templateId: string | undefined) {
  return useGetProjectTemplate(templateId ?? "", {
    query: { enabled: Boolean(templateId), staleTime: 5 * 60_000 },
  });
}

export function invalidateProjectLists(queryClient: QueryClient) {
  return queryClient.invalidateQueries({ queryKey: getListProjectsQueryKey() });
}

export function storeProject(queryClient: QueryClient, project: ProjectDetail) {
  queryClient.setQueryData(getGetProjectQueryKey(project.id), project);
  return invalidateProjectLists(queryClient);
}

export function fetchLatestProject(queryClient: QueryClient, projectId: string) {
  return queryClient.fetchQuery({ ...getGetProjectQueryOptions(projectId), staleTime: 0 });
}

export function invalidateTaskLists(queryClient: QueryClient) {
  return queryClient.invalidateQueries({ queryKey: getListTasksQueryKey() });
}
