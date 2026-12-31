import { createFileRoute } from "@tanstack/react-router";

import { movedPage } from "@/app/moved-page";
import { meQueryOptions } from "@/app/session";
import { divisionTeamsSearchSchema } from "@/features/org/search";

export const Route = createFileRoute("/_app/org/divisions/$divisionId/")({
  validateSearch: divisionTeamsSearchSchema,
  beforeLoad: ({ context: { queryClient }, location, params }) => {
    const me = queryClient.getQueryData(meQueryOptions.queryKey);
    const manages = me?.permissions.manage_organization === true;
    throw movedPage(location, {
      to: manages ? "/admin/divisions/$divisionId" : "/divisions/$divisionId",
      params,
    });
  },
});
