import { msg } from "@lingui/core/macro";
import { createFileRoute } from "@tanstack/react-router";

import { keepNavigationOrigin, originSearchParam } from "@/app/navigation-origin";
import { DivisionPage } from "@/features/org/components/division-page";
import {
  type InferSearch,
  listSearchMiddlewares,
  listSearchSchema,
  optionalEnum,
  optionalText,
  uuid,
} from "@/shared/lib/search";

const title = msg`Division`;

const searchSchema = listSearchSchema({
  activity: optionalEnum(["open"]),
  q: optionalText(100),
  new: optionalEnum(["team"]),
  team: uuid,
  supervisors: optionalEnum(["edit"]),
  about: optionalEnum(["edit", "mission", "vision"]),
  editMission: uuid,
  rename: optionalEnum(["division"]),
  from: originSearchParam,
});

export const Route = createFileRoute("/_app/org/divisions/$divisionId/")({
  validateSearch: searchSchema,
  search: {
    middlewares: [
      ...listSearchMiddlewares<InferSearch<typeof searchSchema>>(),
      keepNavigationOrigin<InferSearch<typeof searchSchema>>(),
    ],
  },
  staticData: { title },
  component: DivisionPage,
});
