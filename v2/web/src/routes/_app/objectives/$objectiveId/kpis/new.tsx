import { msg } from "@lingui/core/macro";
import { createFileRoute } from "@tanstack/react-router";

import { KpiCreatePage } from "@/features/objectives/components/kpi-form-page";

const title = msg`Add KPI`;

export const Route = createFileRoute("/_app/objectives/$objectiveId/kpis/new")({
  staticData: { title },
  component: KpiCreatePage,
});
