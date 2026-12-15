import { keepPreviousData, type QueryClient } from "@tanstack/react-query";
import { getRouteApi } from "@tanstack/react-router";

import {
  getGetProjectTemplateQueryKey,
  getListProjectTemplatesQueryKey,
  useListProjectTemplates,
} from "@/api/generated/endpoints/projects/projects";

export const templatesRoute = getRouteApi("/_app/projects/templates/");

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

export function invalidateTemplateLists(queryClient: QueryClient) {
  return queryClient.invalidateQueries({ queryKey: getListProjectTemplatesQueryKey() });
}

export function forgetTemplate(queryClient: QueryClient, templateId: string) {
  queryClient.removeQueries({ queryKey: getGetProjectTemplateQueryKey(templateId) });
}
