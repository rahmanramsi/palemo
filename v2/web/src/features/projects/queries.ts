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
import type { PageSize } from "@/shared/lib/search";

export const projectsRoute = getRouteApi("/_app/projects/");
export const projectRoute = getRouteApi("/_app/projects/$projectId");
export const newProjectRoute = getRouteApi("/_app/projects/new");

/** GET /projects for the current URL filters (the API limits rows to readable divisions). */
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

type ProjectTasksSearch = {
  cursor?: string | undefined;
  limit: PageSize;
  q?: string | undefined;
  tasks?: "all" | undefined;
};

/** Rows of the detail page's task preview (D-12: 10–20 rows + "View all (n)"). */
export const PROJECT_TASKS_PREVIEW = 10;

/** The detail shows a preview until the user opens the full list (`tasks=all`, a search or a page). */
export function isProjectTasksPreview(search: ProjectTasksSearch): boolean {
  return search.tasks !== "all" && !search.q && !search.cursor;
}

function projectTasksParams(projectId: string, search: ProjectTasksSearch): ListTasksParams {
  return {
    project_id: projectId,
    limit: isProjectTasksPreview(search) ? PROJECT_TASKS_PREVIEW : search.limit,
    ...(search.cursor ? { cursor: search.cursor } : {}),
    ...(search.q ? { q: search.q } : {}),
  };
}

/** Tasks of one project (GET /tasks?project_id=), cursor in the URL. */
export function useProjectTasks(projectId: string, search: ProjectTasksSearch) {
  return useListTasks(projectTasksParams(projectId, search), {
    query: { placeholderData: keepPreviousData },
  });
}

/**
 * Starts the project's task list request during the detail page's first render, in parallel with
 * GET /projects/{id} (the id comes from the route params), instead of after the project arrives.
 * Same query key as useProjectTasks, so the section reuses the response. No subscription here.
 */
export function usePrefetchProjectTasks(projectId: string, search: ProjectTasksSearch) {
  const { queryKey, queryFn } = getListTasksQueryOptions(projectTasksParams(projectId, search));
  // The generated options type allows `skipToken`; these options never use it.
  usePrefetchQuery({ queryKey, queryFn: queryFn as Exclude<typeof queryFn, typeof skipToken> });
}

/** Template picker search (F-6): `q` + `limit`, only while the list is open. */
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

// ---------------------------------------------------------------------------------------------
// Cache helpers used by mutations.

export function invalidateProjectLists(queryClient: QueryClient) {
  return queryClient.invalidateQueries({ queryKey: getListProjectsQueryKey() });
}

/** Store a fresh project (mutation response) and refresh the lists it appears in. */
export function storeProject(queryClient: QueryClient, project: ProjectDetail) {
  queryClient.setQueryData(getGetProjectQueryKey(project.id), project);
  return invalidateProjectLists(queryClient);
}

/** Refetch one project (after 412): the latest record with its current version. */
export function fetchLatestProject(queryClient: QueryClient, projectId: string) {
  return queryClient.fetchQuery({ ...getGetProjectQueryOptions(projectId), staleTime: 0 });
}

/** Task lists (project tasks, my work) after a task was created in a project. */
export function invalidateTaskLists(queryClient: QueryClient) {
  return queryClient.invalidateQueries({ queryKey: getListTasksQueryKey() });
}
