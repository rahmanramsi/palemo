import { msg } from "@lingui/core/macro";
import { createFileRoute } from "@tanstack/react-router";

import { originSearchParam } from "@/app/navigation-origin";
import { DivisionKpisPage } from "@/features/objectives/components/division-kpis-page";
import {
  type InferSearch,
  listSearchMiddlewares,
  listSearchSchema,
  optionalBoolean,
  optionalEnum,
  uuid,
  yearParam,
} from "@/shared/lib/search";

const title = msg`KPIs`;

const searchSchema = listSearchSchema({
  activity: optionalEnum(["open"]),
  division: uuid,
  year: yearParam,
  risk: optionalEnum(["on_track", "at_risk", "late", "not_measured"]),
  view: optionalEnum(["periods"]),
  needs_checkin: optionalBoolean,
  about: optionalEnum(["edit", "mission", "vision"]),
  editMission: uuid,
  rename: optionalEnum(["division"]),
  supervisors: optionalEnum(["edit"]),
  from: originSearchParam,
});

export const Route = createFileRoute("/_app/division/kpis")({
  validateSearch: searchSchema,
  search: { middlewares: listSearchMiddlewares<InferSearch<typeof searchSchema>>() },
  staticData: { title },
  component: DivisionKpisPage,
});
