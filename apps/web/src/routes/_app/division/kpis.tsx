import { createFileRoute } from "@tanstack/react-router";

import { movedPage } from "@/app/moved-page";
import { goalTableParams } from "@/features/objectives/goals/goal-search";
import { searchObject } from "@/shared/lib/search";

export const Route = createFileRoute("/_app/division/kpis")({
  validateSearch: searchObject(goalTableParams),
  beforeLoad: ({ location }) => {
    const search = { group: "kpi", ...(location.search as Record<string, unknown>) };
    throw movedPage({ ...location, search }, { to: "/division" });
  },
});
