import { msg } from "@lingui/core/macro";
import { createFileRoute } from "@tanstack/react-router";

import { DashboardOverviewPage } from "@/features/dashboard/components/overview-page";
import { panelParam } from "@/features/dashboard/panel/panel-ref";
import { carryChosenYear } from "@/shared/lib/chosen-year";
import {
  type InferSearch,
  listSearchMiddlewares,
  listSearchSchema,
  uuid,
  yearParam,
} from "@/shared/lib/search";

const title = msg`Performance`;

const searchSchema = listSearchSchema({
  year: yearParam,
  division: uuid,
  show: panelParam,
});

type OverviewSearch = InferSearch<typeof searchSchema>;

export const Route = createFileRoute("/_app/overview/")({
  validateSearch: searchSchema,
  search: {
    middlewares: [...listSearchMiddlewares<OverviewSearch>(), carryChosenYear<OverviewSearch>()],
  },
  staticData: { title },
  component: DashboardOverviewPage,
});
