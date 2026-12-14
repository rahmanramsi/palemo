import type { MessageDescriptor } from "@lingui/core";
import { createRouter } from "@tanstack/react-router";

import { queryClient, setUnauthorizedHandler } from "@/app/query-client";
import { DefaultRouteError } from "@/app/error-pages";
import { reportError } from "@/app/error-reporter";
import { meQueryOptions } from "@/app/session";
import { resetSessionCache } from "@/app/session-cache";
import { routeTree } from "@/routeTree.gen";

export const router = createRouter({
  routeTree,
  context: { queryClient },
  defaultPreload: "intent",
  // Let TanStack Query own caching; the router always asks the loader (which reads the Query cache).
  defaultPreloadStaleTime: 0,
  scrollRestoration: true,
  // Every error caught by a route error boundary is reported (W12); the UI shows DefaultRouteError
  // (inside the shell for signed-in screens, a full page otherwise; 403 shows Forbidden).
  defaultOnCatch: (error) => reportError(error),
  defaultErrorComponent: DefaultRouteError,
});

// A route chunk that fails to load makes TanStack reload the page once (a new deploy replaced the
// chunk), unless `tanstack_router_reload:<message>` is set. Offline, that reload can only end on
// the browser's offline page and loses the SPA state, so mark the reload as done: the route's
// error UI (DefaultRouteError) shows instead, and its Try again re-imports the chunk.
// (TanStack reads sessionStorage unguarded here too, so a storage error would surface either way.)
window.addEventListener("vite:preloadError", ({ payload }) => {
  if (!navigator.onLine) sessionStorage.setItem(`tanstack_router_reload:${payload.message}`, "1");
});

// PLAN §3: 401 → sign in, then come back here. The session is gone (expired, signed out
// everywhere, revoked by Ecopa back-channel logout), so the previous user's cached data is purged
// (like sign-out); the next user, possibly of another tenant, must not see it. Purging after the
// navigation keeps the /me refetch's 401 from re-entering this handler. Concurrent 401s share one
// purge. Skipped on /login (no loop) and /onboarding (that page explains its own expired link).
// "Session ended" is shown only when there was a session (a first visit has no /me yet); the
// contract has one 401 code (`unauthenticated`), so expiry and revocation read the same.
// Other tabs and focus re-checks: src/app/session-sync.ts (installed by the account menu).
let purging = false;
setUnauthorizedHandler(() => {
  const location = router.state.location;
  if (location.pathname === "/login" || location.pathname.startsWith("/onboarding/") || purging)
    return;
  purging = true;
  const hadSession = queryClient.getQueryData(meQueryOptions.queryKey) !== undefined;
  void router
    .navigate({
      to: "/login",
      search: { redirect: location.href, error: hadSession ? "session_expired" : undefined },
      replace: true,
    })
    .then(() => resetSessionCache(queryClient))
    .finally(() => {
      purging = false;
    });
});

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
  interface StaticDataRouteOption {
    /** Localized page title: shown in the top bar, the page <h1> and document.title. */
    title?: MessageDescriptor;
    /** Title for users who see every division (`view_all_divisions`), e.g. "Objectives". */
    allDivisionsTitle?: MessageDescriptor;
  }
}
