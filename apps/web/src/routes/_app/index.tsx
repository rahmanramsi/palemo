import { createFileRoute, Navigate, redirect } from "@tanstack/react-router";

import { homeFor, homeOf, shellViewerOf } from "@/app/shell/shell-model";
import { NoDivisionPage } from "@/app/no-division-page";
import { meQueryOptions, useSession, viewRole } from "@/app/session";

export const Route = createFileRoute("/_app/")({
  beforeLoad: ({ context: { queryClient } }) => {
    const me = queryClient.getQueryData(meQueryOptions.queryKey);
    if (me && viewRole(me)) throw redirect({ ...homeOf(shellViewerOf(me)), replace: true });
  },
  component: Home,
});

function Home() {
  const { status, role, me } = useSession();
  if (status === "loading") return null;
  if (!role) return <NoDivisionPage />;
  return <Navigate {...(me ? homeOf(shellViewerOf(me)) : homeFor(role))} replace />;
}
