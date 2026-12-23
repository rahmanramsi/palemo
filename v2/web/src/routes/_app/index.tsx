import { createFileRoute, Navigate, redirect } from "@tanstack/react-router";

import { homeFor } from "@/app/shell/shell-model";
import { NoDivisionPage } from "@/app/no-division-page";
import { meQueryOptions, useSession, viewRole } from "@/app/session";

export const Route = createFileRoute("/_app/")({
  beforeLoad: ({ context: { queryClient } }) => {
    const me = queryClient.getQueryData(meQueryOptions.queryKey);
    const role = viewRole(me);
    if (me && role) throw redirect({ ...homeFor(role), replace: true });
  },
  component: Home,
});

function Home() {
  const { status, role } = useSession();
  if (status === "loading") return null;
  if (!role) return <NoDivisionPage />;
  return <Navigate {...homeFor(role)} replace />;
}
