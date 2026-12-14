import { msg } from "@lingui/core/macro";
import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/mini";

import { KpiDetailPage } from "@/features/objectives/components/kpi-detail-page";
import { isoDate, optionalEnum } from "@/shared/lib/search";

const title = msg`KPI`;

// KPI detail (PLAN §4 "Detail KPI", R6; contract-web.md §B/§C). Overlays (UX §8.2):
// - `checkin=new`: "Add check-in"; `period` (KpiPeriod.start) optional, default = the KPI's
//   `due_period_start`, else its current period.
// - `checkin=edit&period=<KpiPeriod.start>`: edit or delete that period's check-in (If-Match).
// - `task=new`: add a task under this KPI.
// - `actual=edit`: "Update actual" of a manual KPI.
const searchSchema = z.object({
  checkin: optionalEnum(["new", "edit"]),
  period: isoDate,
  task: optionalEnum(["new"]),
  actual: optionalEnum(["edit"]),
});

export type KpiDetailSearch = z.infer<typeof searchSchema>;

export const Route = createFileRoute("/_app/kpis/$kpiId")({
  validateSearch: searchSchema,
  staticData: { title },
  component: KpiDetailPage,
});
