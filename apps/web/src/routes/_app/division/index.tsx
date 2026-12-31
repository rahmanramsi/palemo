import { msg } from "@lingui/core/macro";
import { createFileRoute } from "@tanstack/react-router";

import { originSearchParam } from "@/app/navigation-origin";
import { DivisionPage } from "@/features/objectives/components/division-page";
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

const title = msg`My division`;
const allDivisionsTitle = msg`Divisions`;

const searchSchema = listSearchSchema({
  activity: optionalEnum(["open"]),
  division: uuid,
  view: optionalEnum(["map"]),
  year: yearParam,
  q: optionalText(100),
  risk: optionalEnum(["late"]),
  mission: uuid,
  new: optionalEnum(["objective"]),
  edit: uuid,
  about: optionalEnum(["mission", "vision", "division"]),
  editMission: uuid,
  from: originSearchParam,
});

export const Route = createFileRoute("/_app/division/")({
  validateSearch: searchSchema,
  search: {
    middlewares: [
      ...listSearchMiddlewares<InferSearch<typeof searchSchema>>(),
      carryChosenYear<InferSearch<typeof searchSchema>>(),
    ],
  },
  staticData: { title, allDivisionsTitle },
  component: DivisionPage,
});
