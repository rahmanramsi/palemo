import { msg } from "@lingui/core/macro";
import { createFileRoute } from "@tanstack/react-router";

import { originSearchParam } from "@/app/navigation-origin";
import { DivisionMembersPage } from "@/features/objectives/components/division-members-page";
import { carryChosenYear } from "@/shared/lib/chosen-year";
import {
  type InferSearch,
  listSearchMiddlewares,
  listSearchSchema,
  optionalEnum,
  uuid,
  yearParam,
} from "@/shared/lib/search";

const title = msg`Members`;

const searchSchema = listSearchSchema({
  activity: optionalEnum(["open"]),
  year: yearParam,
  about: optionalEnum(["mission", "vision", "division"]),
  editMission: uuid,
  from: originSearchParam,
});

export const Route = createFileRoute("/_app/division/members")({
  validateSearch: searchSchema,
  search: {
    middlewares: [
      ...listSearchMiddlewares<InferSearch<typeof searchSchema>>(),
      carryChosenYear<InferSearch<typeof searchSchema>>(),
    ],
  },
  staticData: { title },
  component: DivisionMembersPage,
});
