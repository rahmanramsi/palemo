import { createFileRoute, redirect } from "@tanstack/react-router";

import { isUnauthenticatedError } from "@/api/client";
import { AppLayoutError } from "@/app/error-pages";
import { isSessionUnavailable, meQueryOptions } from "@/app/session";
import { AppShell } from "@/app/shell/app-shell";

export const Route = createFileRoute("/_app")({
  beforeLoad: async ({ context: { queryClient }, location }) => {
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
      if (isSessionUnavailable(error)) return;
      throw error;
    }
  },
  component: AppShell,
  errorComponent: AppLayoutError,
});
