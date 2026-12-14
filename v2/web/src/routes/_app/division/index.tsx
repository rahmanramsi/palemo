import { msg } from "@lingui/core/macro";
import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/mini";

import { DivisionPage } from "@/features/objectives/components/division-page";
import {
  listSearchMiddlewares,
  listSearchSchema,
  optionalEnum,
  optionalText,
  uuid,
  yearParam,
} from "@/shared/lib/search";

const title = msg`My division`;
const allDivisionsTitle = msg`Divisions`;

// `division` switches between the caller's divisions, `year` picks the objectives' year (default:
// current year), `mission` one mission's objectives. Users who see every division get "Divisions": without `division` the divisions
// list (`q` name search, cursor paging), never an arbitrary first one. Overlays: `new=objective`, `edit=<objective id>`, `about=edit` (vision/mission; `about=mission` opens it with a new mission row).
const searchSchema = listSearchSchema({
  division: uuid,
  year: yearParam,
  q: optionalText(100),
  // Objectives of one risk status (GET /objectives `risk` = `risk_status`): the target of the
  // risk counts on the division overview (F-r3-031).
  risk: optionalEnum(["on_track", "at_risk", "late", "not_measured"]),
  // Objectives of one mission (GET /objectives `mission_id`; active or archived).
  mission: uuid,
  new: optionalEnum(["objective"]),
  edit: uuid,
  about: optionalEnum(["edit", "mission"]),
  // Rename dialog of the division frame (F-r3-017).
  rename: optionalEnum(["division"]),
  // Supervisors dialog of the division frame (F-r5-007).
  supervisors: optionalEnum(["edit"]),
});

export const Route = createFileRoute("/_app/division/")({
  validateSearch: searchSchema,
  search: { middlewares: listSearchMiddlewares<z.infer<typeof searchSchema>>() },
  staticData: { title, allDivisionsTitle },
  component: DivisionPage,
});
