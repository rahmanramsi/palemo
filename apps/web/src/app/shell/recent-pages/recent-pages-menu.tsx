import { useLingui } from "@lingui/react/macro";
import { useRouter, useRouterState } from "@tanstack/react-router";
import { HistoryIcon } from "lucide-react";
import { useEffect } from "react";

import type { Me } from "@/api/generated/model/me";
import { withoutInferredOrigin } from "@/app/navigation-origin";
import { useSession } from "@/app/session";
import {
  canOpenRecentPage,
  isConsoleRoute,
  isRecentRedirectRoute,
  recentPageIdentity,
  recentPageOfVisit,
  shownRecentPages,
  type RecentPage,
} from "@/app/shell/recent-pages/model";
import { useNamedRecentPages } from "@/app/shell/recent-pages/names";
import {
  forgetRecentPages,
  useRecentPages,
  type RecentPagesScope,
} from "@/app/shell/recent-pages/store";
import { useShellState } from "@/app/shell/shell-state";
import {
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";

export function RecentPagesMenuGroup() {
  const { me } = useSession();
  if (!me) return null;
  return (
    <RecentPages
      me={me}
      scope={{
        tenantId: me.tenant.id,
        userId: me.user.id,
        divisionId: me.active_division_id ?? null,
      }}
    />
  );
}

function RecentPages({ me, scope }: { me: Me; scope: RecentPagesScope }) {
  const { t } = useLingui();
  const router = useRouter();
  const { divisionId } = scope;
  const current = useRouterState({
    select: ({ location, matches }) => {
      const leaf = matches.at(-1);
      const autoSelected = location.state.palemoAutoSelected;
      const page = recentPageOfVisit({ ...leaf, autoSelected }, 0);
      return page ? recentPageIdentity(page) : null;
    },
  });
  const inConsole = useShellState().space === "console";
  const pages = shownRecentPages(
    useRecentPages(scope),
    current,
    (page) => isConsoleRoute(page.route) === inConsole && canOpenRecentPage(page, me),
  );
  const named = useNamedRecentPages(pages, divisionId);
  const gone = named
    .filter((item) => item.gone)
    .map((item) => recentPageIdentity(item.page))
    .join(" ");
  const { tenantId, userId } = scope;
  useEffect(() => {
    if (gone) forgetRecentPages({ tenantId, userId, divisionId }, gone.split(" "));
  }, [gone, tenantId, userId, divisionId]);

  const locationOf = (page: RecentPage) => ({
    to: router.routesById[page.route as keyof typeof router.routesById].fullPath,
    params: page.params,
    search: page.division ? { division: page.division } : {},
  });
  const shown = named.filter((item) => !item.gone);
  if (shown.length === 0) return null;
  return (
    <>
      <DropdownMenuGroup>
        <DropdownMenuLabel>{t`Recently opened`}</DropdownMenuLabel>
        {shown.map(({ page, label }) => {
          const href = withoutInferredOrigin(
            () => router.buildLocation(locationOf(page) as never).href,
          );
          return (
            <DropdownMenuItem
              key={recentPageIdentity(page)}
              render={<a href={href} />}
              onClick={(event) => {
                if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey) return;
                event.preventDefault();
                if (isRecentRedirectRoute(page.route)) {
                  forgetRecentPages(scope, [recentPageIdentity(page)]);
                }
                void withoutInferredOrigin(() => router.navigate({ href }));
              }}
            >
              <HistoryIcon aria-hidden="true" />
              <span className="min-w-0 truncate">{label}</span>
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuGroup>
      <DropdownMenuSeparator />
    </>
  );
}
