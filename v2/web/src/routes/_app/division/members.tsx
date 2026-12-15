import { msg } from "@lingui/core/macro";
import { createFileRoute } from "@tanstack/react-router";

import { originSearchParam } from "@/app/navigation-origin";
import { DivisionMembersPage } from "@/features/objectives/components/division-members-page";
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
  division: uuid,
  year: yearParam,
  about: optionalEnum(["edit", "mission", "vision"]),
  editMission: uuid,
  rename: optionalEnum(["division"]),
  supervisors: optionalEnum(["edit"]),
  from: originSearchParam,
});

export const Route = createFileRoute("/_app/division/members")({
  validateSearch: searchSchema,
  search: { middlewares: listSearchMiddlewares<InferSearch<typeof searchSchema>>() },
  staticData: { title },
  component: DivisionMembersPage,
});
