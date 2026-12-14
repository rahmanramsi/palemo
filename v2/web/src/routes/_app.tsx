import { createFileRoute, redirect } from "@tanstack/react-router";

import { isUnauthenticatedError } from "@/api/client";
import { AppLayoutError } from "@/app/error-pages";
import { isSessionUnavailable, meQueryOptions } from "@/app/session";
import { AppShell } from "@/app/shell/app-shell";

// Pathless layout: every signed-in screen renders inside the application shell.
// Route guard (PLAN §3): `/me` must load first (cached after the first navigation).
// 401 → /login?redirect=<path>; 403 → forbidden page; other failures → "Profile couldn’t be
// loaded" + Try again (AppLayoutError). Display only: the API
// authorizes every request itself.
export const Route = createFileRoute("/_app")({
  beforeLoad: async ({ context: { queryClient }, location }) => {
    // Dev builds without a running API: skip straight to the role preview (no refetch per page).
    if (
      import.meta.env.DEV &&
      isSessionUnavailable(queryClient.getQueryState(meQueryOptions.queryKey)?.error)
    ) {
      return;
    }
    try {
      await queryClient.ensureQueryData(meQueryOptions);
    } catch (error) {
      if (isUnauthenticatedError(error)) {
        throw redirect({ to: "/login", search: { redirect: location.href }, replace: true });
      }
      if (isSessionUnavailable(error)) return; // dev-only role preview (always false in production)
      throw error;
    }
  },
  component: AppShell,
  errorComponent: AppLayoutError,
});
