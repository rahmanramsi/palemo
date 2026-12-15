import { msg } from "@lingui/core/macro";
import { createFileRoute } from "@tanstack/react-router";

import { keepNavigationOrigin, originSearchParam } from "@/app/navigation-origin";
import { KpiDetailPage } from "@/features/objectives/components/kpi-detail-page";
import { type InferSearch, isoDate, optionalEnum, searchObject } from "@/shared/lib/search";

const title = msg`KPI`;

const searchSchema = searchObject({
  activity: optionalEnum(["open"]),
  checkin: optionalEnum(["new", "edit"]),
  period: isoDate,
  task: optionalEnum(["new"]),
  actual: optionalEnum(["edit"]),
  from: originSearchParam,
});

export type KpiDetailSearch = InferSearch<typeof searchSchema>;

export const Route = createFileRoute("/_app/kpis/$kpiId")({
  validateSearch: searchSchema,
  search: { middlewares: [keepNavigationOrigin<KpiDetailSearch>()] },
  staticData: { title },
  component: KpiDetailPage,
});
