import { createFileRoute } from "@tanstack/react-router";

import { movedPage } from "@/app/moved-page";
import { meQueryOptions } from "@/app/session";

export const Route = createFileRoute("/_app/org/")({
  beforeLoad: ({ context: { queryClient }, location }) => {
    const me = queryClient.getQueryData(meQueryOptions.queryKey);
    const manages = me?.permissions.manage_organization === true;
    throw movedPage(location, { to: manages ? "/admin/divisions" : "/divisions" });
  },
});
