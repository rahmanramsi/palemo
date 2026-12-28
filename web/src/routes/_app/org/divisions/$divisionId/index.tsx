import { msg } from "@lingui/core/macro";
import { createFileRoute } from "@tanstack/react-router";

import { keepNavigationOrigin, originSearchParam } from "@/app/navigation-origin";
import { DivisionPage } from "@/features/org/components/division-page";
import { carryChosenYear } from "@/shared/lib/chosen-year";
import {
  type InferSearch,
  listSearchMiddlewares,
  listSearchSchema,
  optionalEnum,
  optionalText,
  uuid,
  yearParam,
} from "@/shared/lib/search";

const title = msg`Division`;

const searchSchema = listSearchSchema({
  activity: optionalEnum(["open"]),
  year: yearParam,
  q: optionalText(100),
  new: optionalEnum(["team"]),
  team: uuid,
  about: optionalEnum(["mission", "vision", "division"]),
  editMission: uuid,
  from: originSearchParam,
});

export const Route = createFileRoute("/_app/org/divisions/$divisionId/")({
  validateSearch: searchSchema,
  search: {
    middlewares: [
      ...listSearchMiddlewares<InferSearch<typeof searchSchema>>(),
      carryChosenYear<InferSearch<typeof searchSchema>>(),
      keepNavigationOrigin<InferSearch<typeof searchSchema>>(),
    ],
  },
  staticData: { title },
  component: DivisionPage,
});
