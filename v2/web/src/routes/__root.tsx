import type { QueryClient } from "@tanstack/react-query";
import { createRootRouteWithContext, Outlet } from "@tanstack/react-router";

import { NotFound, RouteError } from "@/app/error-pages";
import { useDocumentTitle } from "@/app/shell/app-shell";

export interface RouterContext {
  queryClient: QueryClient;
}

export const Route = createRootRouteWithContext<RouterContext>()({
  component: RootLayout,
  notFoundComponent: NotFound,
  // Errors are reported once by the router's defaultOnCatch (src/app/router.ts).
  errorComponent: RouteError,
});

function RootLayout() {
  useDocumentTitle();
  return <Outlet />;
}
