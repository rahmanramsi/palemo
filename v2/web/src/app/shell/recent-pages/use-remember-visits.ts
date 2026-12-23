import { useRouter } from "@tanstack/react-router";
import { useEffect, useEffectEvent } from "react";

import { useSession } from "@/app/session";
import {
  canOpenRecentPage,
  isRecentFormRoute,
  isRecentRedirectRoute,
  recentPageIdentity,
  recentPageOf,
  type RecentPage,
} from "@/app/shell/recent-pages/model";
import {
  clearRecentPagesOfOthers,
  forgetRecentPages,
  rememberRecentPage,
} from "@/app/shell/recent-pages/store";
import { takeFormDone } from "@/shared/overlays/use-overlay-param";

export function useRememberVisits(): void {
  const router = useRouter();
  const { me } = useSession();
  const tenantId = me?.tenant.id;
  const userId = me?.user.id;
  const divisionId = me?.active_division_id ?? null;
  const canOpen = useEffectEvent((page: RecentPage) => me !== null && canOpenRecentPage(page, me));

  useEffect(() => {
    if (tenantId && userId) clearRecentPagesOfOthers({ tenantId, userId });
  }, [tenantId, userId]);

  useEffect(() => {
    if (!tenantId || !userId) return;
    const scope = { tenantId, userId, divisionId };
    let lastPath: string | null = null;
    let previous: RecentPage | null = null;
    const remember = () => {
      const { location, matches } = router.state;
      const leaf = matches.at(-1);
      const search = leaf?.search as { division?: unknown } | undefined;
      const page = recentPageOf(leaf?.routeId, leaf?.params, search?.division, Date.now());
      const pathChanged = lastPath !== location.pathname;
      lastPath = location.pathname;
      const formDone = pathChanged && takeFormDone();
      if (formDone && previous && isRecentFormRoute(previous.route)) {
        forgetRecentPages(scope, [recentPageIdentity(previous, divisionId)]);
      }
      if (page && canOpen(page) && !isRecentRedirectRoute(page.route)) {
        rememberRecentPage(scope, page);
      }
      previous = page;
    };
    remember();
    return router.subscribe("onResolved", remember);
  }, [router, tenantId, userId, divisionId]);
}
