import type { MessageDescriptor } from "@lingui/core";
import { createRouter } from "@tanstack/react-router";

import { queryClient, setUnauthorizedHandler } from "@/app/query-client";
import { DefaultRouteError } from "@/app/error-pages";
import { reportError } from "@/app/error-reporter";
import { readCurrentPageWith } from "@/app/navigation-origin";
import { meQueryOptions } from "@/app/session";
import { resetSessionCache } from "@/app/session-cache";
import { PAGE_SCROLLER_ID } from "@/app/shell/page-scroller";
import { clearRecentPages } from "@/app/shell/recent-pages/store";
import { clearSpaces } from "@/app/shell/spaces/memory";
import { noteShownYear } from "@/shared/lib/chosen-year";
import { clearRouterReloadMarksUnlessChunkFailed, notePageChunkFailure } from "@/shared/lib/lazy";
import { routeTree } from "@/routeTree.gen";

export const router = createRouter({
  routeTree,
  context: { queryClient },
  defaultPreload: "intent",
  defaultPreloadStaleTime: 0,
  scrollRestoration: true,
  scrollToTopSelectors: [`#${PAGE_SCROLLER_ID}`],
  defaultOnCatch: (error) => reportError(error),
  defaultErrorComponent: DefaultRouteError,
});

router.subscribe("onBeforeLoad", ({ toLocation }) => noteShownYear(toLocation));

readCurrentPageWith(() => {
  const { location, matches } = router.state;
  return { pathname: location.pathname, routeId: matches.at(-1)?.routeId, search: location.search };
});

window.addEventListener("vite:preloadError", ({ payload }) =>
  notePageChunkFailure(payload.message),
);
router.subscribe("onResolved", clearRouterReloadMarksUnlessChunkFailed);

function pageHandlesItsOwnUnauthorized(pathname: string): boolean {
  return pathname === "/login" || pathname.startsWith("/onboarding/");
}

let purgeSharedByConcurrent401s = false;
setUnauthorizedHandler(() => {
  clearRecentPages();
  clearSpaces();
  const location = router.state.location;
  if (pageHandlesItsOwnUnauthorized(location.pathname) || purgeSharedByConcurrent401s) return;
  purgeSharedByConcurrent401s = true;
  const hadSessionSoNotFirstVisit = queryClient.getQueryData(meQueryOptions.queryKey) !== undefined;
  void router
    .navigate({
      to: "/login",
      search: {
        redirect: location.href,
        error: hadSessionSoNotFirstVisit ? "session_expired" : undefined,
      },
      replace: true,
    })
    .then(() => resetSessionCache(queryClient))
    .finally(() => {
      purgeSharedByConcurrent401s = false;
    });
});

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
  interface StaticDataRouteOption {
    title?: MessageDescriptor;
    allDivisionsTitle?: MessageDescriptor;
  }
}
