import { msg } from "@lingui/core/macro";
import { createFileRoute } from "@tanstack/react-router";

import { originSearchParam } from "@/app/navigation-origin";
import { DivisionTasksPage } from "@/features/objectives/components/division-tasks-page";
import {
  type InferSearch,
  listSearchMiddlewares,
  listSearchSchema,
  optionalEnum,
  uuid,
  yearParam,
} from "@/shared/lib/search";

const title = msg`Tasks`;

const searchSchema = listSearchSchema({
  activity: optionalEnum(["open"]),
  division: uuid,
  year: yearParam,
  pic: uuid,
  view: optionalEnum(["board"]),
  rejected: optionalEnum(["show"]),
  label: uuid,
  about: optionalEnum(["edit", "mission", "vision"]),
  editMission: uuid,
  rename: optionalEnum(["division"]),
  supervisors: optionalEnum(["edit"]),
  task: uuid,
  from: originSearchParam,
});

export const Route = createFileRoute("/_app/division/tasks")({
  validateSearch: searchSchema,
  search: { middlewares: listSearchMiddlewares<InferSearch<typeof searchSchema>>() },
  staticData: { title },
  component: DivisionTasksPage,
});
