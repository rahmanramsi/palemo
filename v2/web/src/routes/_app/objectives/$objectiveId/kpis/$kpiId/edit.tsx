import { msg } from "@lingui/core/macro";
import { createFileRoute } from "@tanstack/react-router";

import { KpiEditPage } from "@/features/objectives/components/kpi-form-page";

const title = msg`Edit KPI`;

export const Route = createFileRoute("/_app/objectives/$objectiveId/kpis/$kpiId/edit")({
  staticData: { title },
  component: KpiEditPage,
});
