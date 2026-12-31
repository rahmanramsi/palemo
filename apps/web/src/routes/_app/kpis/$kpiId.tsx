import { msg } from "@lingui/core/macro";
import { createFileRoute } from "@tanstack/react-router";

import { keepNavigationOrigin, originSearchParam } from "@/app/navigation-origin";
import { KpiDetailPage } from "@/features/objectives/components/kpi-detail-page";
import { goalStackParam } from "@/features/objectives/goals/goal-ref";
import { type InferSearch, isoDate, optionalEnum, searchObject, uuid } from "@/shared/lib/search";

const title = msg`KPI`;

const searchSchema = searchObject({
  activity: optionalEnum(["open"]),
  checkin: optionalEnum(["new", "edit"]),
  period: isoDate,
  kpi: uuid,
  edit: uuid,
  people: uuid,
  new: optionalEnum(["objective"]),
  show: goalStackParam,
  task: optionalEnum(["new"]),
  from: originSearchParam,
});

export type KpiDetailSearch = InferSearch<typeof searchSchema>;

export const Route = createFileRoute("/_app/kpis/$kpiId")({
  validateSearch: searchSchema,
  search: { middlewares: [keepNavigationOrigin<KpiDetailSearch>()] },
  staticData: { title },
  component: KpiDetailPage,
});
