import { msg } from "@lingui/core/macro";
import { createFileRoute } from "@tanstack/react-router";

import { DashboardWorkloadPage } from "@/features/dashboard/components/workload-page";
import { panelParam } from "@/features/dashboard/panel/panel-ref";
import { isoWeek, searchObject, uuid } from "@/shared/lib/search";

const title = msg`Workload`;

const searchSchema = searchObject({
  division_id: uuid,
  week: isoWeek,
  person: uuid,
  show: panelParam,
});

export const Route = createFileRoute("/_app/workload")({
  validateSearch: searchSchema,
  staticData: { title },
  component: DashboardWorkloadPage,
});
