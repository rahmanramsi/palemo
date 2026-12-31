import { msg } from "@lingui/core/macro";
import { createFileRoute } from "@tanstack/react-router";

import { originSearchParam } from "@/app/navigation-origin";
import { MembersPage } from "@/features/people/components/members-page";
import { panelParam } from "@/features/dashboard/panel/panel-ref";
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
  activity: optionalEnum(["open", "division"]),
  year: yearParam,
  division: uuid,
  about: optionalEnum(["mission", "vision", "division"]),
  editMission: uuid,
  from: originSearchParam,
  show: panelParam,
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
  component: MembersPage,
});
