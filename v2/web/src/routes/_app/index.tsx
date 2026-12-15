import { createFileRoute, Navigate, redirect } from "@tanstack/react-router";

import { homeFor } from "@/app/navigation";
import { meQueryOptions, useSession } from "@/app/session";

export const Route = createFileRoute("/_app/")({
  beforeLoad: ({ context: { queryClient } }) => {
    const me = queryClient.getQueryData(meQueryOptions.queryKey);
    if (me) throw redirect({ ...homeFor(me.role), replace: true });
  },
  component: Home,
});

function Home() {
  const { status, role } = useSession();
  if (status === "loading") return null;
  return <Navigate {...homeFor(role)} replace />;
}
