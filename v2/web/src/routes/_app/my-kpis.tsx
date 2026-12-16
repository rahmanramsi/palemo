import { msg } from "@lingui/core/macro";
import { createFileRoute } from "@tanstack/react-router";

import { MyKpisPage } from "@/features/my-kpis/components/my-kpis-page";
import { type InferSearch, optionalEnum, searchObject, uuid, yearParam } from "@/shared/lib/search";

const title = msg`My KPIs`;

const searchSchema = searchObject({
  year: yearParam,
  kpi: uuid,
  checkin: optionalEnum(["new", "all"]),
});

export type MyKpisSearch = InferSearch<typeof searchSchema>;

export const Route = createFileRoute("/_app/my-kpis")({
  validateSearch: searchSchema,
  staticData: { title },
  component: MyKpisPage,
});
