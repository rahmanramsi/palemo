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
  year: yearParam,
  risk: optionalEnum(["on_track", "at_risk", "late", "not_measured"]),
  needs_checkin: optionalBoolean,
  about: optionalEnum(["mission", "vision", "division"]),
  editMission: uuid,
  from: originSearchParam,
});

export const Route = createFileRoute("/_app/division/kpis")({
  validateSearch: searchSchema,
  search: { middlewares: listSearchMiddlewares<InferSearch<typeof searchSchema>>() },
  staticData: { title },
  component: DivisionKpisPage,
});
