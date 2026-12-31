import { msg } from "@lingui/core/macro";
import { createFileRoute, redirect } from "@tanstack/react-router";

import { NoDivisionPage } from "@/app/no-division-page";
import { meQueryOptions } from "@/app/session";
import { hasSpace, hasWork, shellViewerOf } from "@/app/shell/shell-model";
import { goalsLink } from "@/app/shell/spaces/address";
import { readSpaces } from "@/app/shell/spaces/memory";
import { actualsToFillOptions } from "@/features/my-kpis/actuals-to-fill";

const title = msg`Goals`;

export const Route = createFileRoute("/_app/goals")({
  staticData: { title },
  beforeLoad: async ({ context: { queryClient }, location: { search, hash }, preload }) => {
    const me = queryClient.getQueryData(meQueryOptions.queryKey);
    if (!me) return;
    const viewer = shellViewerOf(me);
    if (!hasSpace(viewer, "strategy")) return;
    const memory = readSpaces({ tenantId: me.tenant.id, userId: me.user.id });
    const divisionId = viewer.activeDivisionId;
    const asks = memory.goals === null && divisionId !== null && hasWork(viewer) && !preload;
    const count = asks
      ? await queryClient
          .ensureQueryData(actualsToFillOptions(divisionId))
          .then((data) => data.count)
          .catch(() => 0)
      : 0;
    throw redirect({
      ...goalsLink(viewer, memory, count),
      search,
      ...(hash ? { hash } : {}),
      replace: true,
    } as Parameters<typeof redirect>[0]);
  },
  component: NoDivisionPage,
});
