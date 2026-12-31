import { createFileRoute, redirect } from "@tanstack/react-router";

import { isUnauthenticatedError } from "@/api/client";
import { AppLayoutError } from "@/app/error-pages";
import { isSessionUnavailable, meQueryOptions } from "@/app/session";
import { AppShell } from "@/app/shell/app-shell";
import { optionalString, searchObject, uuid } from "@/shared/lib/search";

const searchSchema = searchObject({ peek: uuid, member: optionalString(73) });

export const Route = createFileRoute("/_app")({
  validateSearch: searchSchema,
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
