// Project templates management (manager/admin): list page, cache helpers. The picker on the
// new-project page searches templates with `useTemplateSearch` (queries.ts).
import { keepPreviousData, type QueryClient } from "@tanstack/react-query";
import { getRouteApi } from "@tanstack/react-router";

import {
  getGetProjectTemplateQueryKey,
  getListProjectTemplatesQueryKey,
  useListProjectTemplates,
} from "@/api/generated/endpoints/projects/projects";

export const templatesRoute = getRouteApi("/_app/projects/templates/");

/** GET /project-templates for the current URL page (ordered by name, then id). */
export function useTemplatesList() {
  const search = templatesRoute.useSearch();
  const query = useListProjectTemplates(
    {
      limit: search.limit,
      ...(search.cursor ? { cursor: search.cursor } : {}),
      ...(search.q ? { q: search.q } : {}),
    },
    { query: { placeholderData: keepPreviousData } },
  );
  return { search, query };
}

/** Every template list (management page and the new-project picker). */
export function invalidateTemplateLists(queryClient: QueryClient) {
  return queryClient.invalidateQueries({ queryKey: getListProjectTemplatesQueryKey() });
}

export function forgetTemplate(queryClient: QueryClient, templateId: string) {
  queryClient.removeQueries({ queryKey: getGetProjectTemplateQueryKey(templateId) });
}
