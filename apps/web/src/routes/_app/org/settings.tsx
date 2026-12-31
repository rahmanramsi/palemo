import { createFileRoute } from "@tanstack/react-router";

import { movedPage } from "@/app/moved-page";

export const Route = createFileRoute("/_app/org/settings")({
  beforeLoad: ({ location }) => {
    throw movedPage(location, { to: "/admin/settings" });
  },
});
