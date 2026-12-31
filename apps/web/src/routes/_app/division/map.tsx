import { msg } from "@lingui/core/macro";
import { createFileRoute } from "@tanstack/react-router";

import { movedPage } from "@/app/moved-page";
import { carryGoalArea } from "@/features/objectives/goals/chosen-goal-area";
import { GoalMapPage } from "@/features/objectives/goals/goal-map-page";
import { goalMapParams, withoutMissionParam } from "@/features/objectives/goals/goal-search";
import { carryChosenYear } from "@/shared/lib/chosen-year";
import { type InferSearch, searchObject } from "@/shared/lib/search";

const title = msg`Map`;

const searchSchema = searchObject(goalMapParams);

export type DivisionMapSearch = InferSearch<typeof searchSchema>;

export const Route = createFileRoute("/_app/division/map")({
  validateSearch: searchSchema,
  search: {
    middlewares: [carryGoalArea<DivisionMapSearch>(), carryChosenYear<DivisionMapSearch>()],
  },
  beforeLoad: ({ location }) => {
    const search = withoutMissionParam(location.search as Record<string, unknown>);
    if (search) throw movedPage({ ...location, search }, { to: "/division/map" });
  },
  staticData: { title },
  component: GoalMapPage,
});
