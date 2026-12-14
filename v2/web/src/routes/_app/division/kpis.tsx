import { msg } from "@lingui/core/macro";
import { createFileRoute } from "@tanstack/react-router";
import type { z } from "zod/mini";

import { DivisionKpisPage } from "@/features/objectives/components/division-kpis-page";
import {
  listSearchMiddlewares,
  listSearchSchema,
  optionalBoolean,
  optionalEnum,
  uuid,
  yearParam,
} from "@/shared/lib/search";

const title = msg`KPIs`;

// Sibling page of /division (IA-36): the division's KPIs of one year (GET /kpis), filtered by risk
// status (`risk`, incl. not_measured): the target of the KPI counts on the division overview.
// `view=periods`: "By period" (KPI × periods, include_periods=true); absent = "List".
// `needs_checkin=true`: "Needs check-in" filter (target of the dashboard count). contract-web.md §C.
// The division frame's dialogs (`about`, `rename`, `supervisors`) work here too.
const searchSchema = listSearchSchema({
  division: uuid,
  year: yearParam,
  risk: optionalEnum(["on_track", "at_risk", "late", "not_measured"]),
  view: optionalEnum(["periods"]),
  needs_checkin: optionalBoolean,
  about: optionalEnum(["edit", "mission"]),
  rename: optionalEnum(["division"]),
  supervisors: optionalEnum(["edit"]),
});

export const Route = createFileRoute("/_app/division/kpis")({
  validateSearch: searchSchema,
  search: { middlewares: listSearchMiddlewares<z.infer<typeof searchSchema>>() },
  staticData: { title },
  component: DivisionKpisPage,
});
