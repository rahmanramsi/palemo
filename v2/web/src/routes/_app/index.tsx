import { createFileRoute, Navigate, redirect } from "@tanstack/react-router";

import { homeFor } from "@/app/navigation";
import { meQueryOptions, useSession } from "@/app/session";

/** "/" sends each role to its first screen (UX §5.1). */
export const Route = createFileRoute("/_app/")({
  beforeLoad: ({ context: { queryClient } }) => {
    // The /_app guard has loaded /me by now; redirect before anything renders.
    const me = queryClient.getQueryData(meQueryOptions.queryKey);
    if (me) throw redirect({ ...homeFor(me.role), replace: true });
  },
  component: Home,
});

/** Dev role preview only (no /me): follow the previewed role. */
function Home() {
  const { status, role } = useSession();
  if (status === "loading") return null;
  return <Navigate {...homeFor(role)} replace />;
}
