import { createFileRoute, redirect } from "@tanstack/react-router";

import { Forbidden } from "@/app/access-pages";
import { meQueryOptions } from "@/app/session";
import { shellViewerOf, spaceHomeOf } from "@/app/shell/shell-model";

export const Route = createFileRoute("/_app/admin/")({
  beforeLoad: ({ context: { queryClient } }) => {
    const me = queryClient.getQueryData(meQueryOptions.queryKey);
    const home = me ? spaceHomeOf(shellViewerOf(me), "console") : null;
    if (home) throw redirect({ to: home.to, replace: true });
  },
  component: () => <Forbidden embedded />,
});
