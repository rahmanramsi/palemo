import { msg } from "@lingui/core/macro";
import { createFileRoute } from "@tanstack/react-router";

import { keepNavigationOrigin, originSearchParam } from "@/app/navigation-origin";
import { PersonalScorePage } from "@/features/scores/components/score-page";
import { carryChosenYear } from "@/shared/lib/chosen-year";
import { type InferSearch, searchObject, yearParam } from "@/shared/lib/search";

const title = msg`Final score`;

const searchSchema = searchObject({
  year: yearParam,
  from: originSearchParam,
});

export type PersonalScoreSearch = InferSearch<typeof searchSchema>;

export const Route = createFileRoute("/_app/scores/$userId")({
  validateSearch: searchSchema,
  search: {
    middlewares: [
      keepNavigationOrigin<PersonalScoreSearch>(),
      carryChosenYear<PersonalScoreSearch>(),
    ],
  },
  staticData: { title },
  component: PersonalScorePage,
});
