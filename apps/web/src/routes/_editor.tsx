import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";

import { isUnauthenticatedError } from "@/api/client";
import { AppLayoutError } from "@/app/error-pages";
import { isSessionUnavailable, meQueryOptions } from "@/app/session";

export const Route = createFileRoute("/_editor")({
  beforeLoad: async ({ context: { queryClient }, location }) => {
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
  component: Outlet,
  errorComponent: AppLayoutError,
});
