import { msg } from "@lingui/core/macro";
import { createFileRoute } from "@tanstack/react-router";

import { OverdueTasksPage } from "@/features/dashboard/components/overdue-tasks-page";
import { panelParam } from "@/features/dashboard/panel/panel-ref";
import {
  type InferSearch,
  listSearchMiddlewares,
  listSearchSchema,
  uuid,
} from "@/shared/lib/search";

const title = msg`Overdue tasks`;

const searchSchema = listSearchSchema({ division: uuid, show: panelParam });

export const Route = createFileRoute("/_app/overview/overdue-tasks")({
  validateSearch: searchSchema,
  search: { middlewares: listSearchMiddlewares<InferSearch<typeof searchSchema>>() },
  staticData: { title },
  component: OverdueTasksPage,
});
