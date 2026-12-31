import { msg } from "@lingui/core/macro";
import { createFileRoute } from "@tanstack/react-router";

import { movedPage } from "@/app/moved-page";
import { carryGoalArea } from "@/features/objectives/goals/chosen-goal-area";
import { goalTableParams, withoutMissionParam } from "@/features/objectives/goals/goal-search";
import { carryGoalView } from "@/features/objectives/goals/goal-view";
import { GoalsPage } from "@/features/objectives/goals/goals-page";
import { carryChosenYear } from "@/shared/lib/chosen-year";
import { type InferSearch, optionalEnum, searchObject } from "@/shared/lib/search";

const title = msg`Goals`;

const searchSchema = searchObject({ ...goalTableParams, view: optionalEnum(["map"]) });

type GoalsSearch = InferSearch<typeof searchSchema>;

export const Route = createFileRoute("/_app/division/")({
  validateSearch: searchSchema,
  search: {
    middlewares: [
      carryGoalView<GoalsSearch>(),
      carryGoalArea<GoalsSearch>(),
      carryChosenYear<GoalsSearch>(),
    ],
  },
  beforeLoad: ({ location, search: { view } }) => {
    const { view: _view, ...asked } = location.search as Record<string, unknown>;
    const search = withoutMissionParam(asked) ?? asked;
    if (view === "map") throw movedPage({ ...location, search }, { to: "/division/map" });
    if (search !== asked) throw movedPage({ ...location, search }, { to: "/division" });
  },
  staticData: { title },
  component: GoalsPage,
});
