import { msg } from "@lingui/core/macro";
import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/mini";

import { MyWorkPage } from "@/features/my-work/components/my-work-page";
import { optionalEnum, searchQuery, uuid } from "@/shared/lib/search";

const title = msg`My work`;

// `due` = the GET /me/tasks filter (`all` = no filter); `q` = title search (≤ 200, debounced).
// `new=task` opens "New task" for a standalone task (UX §8.2); `&division_id=<uuid>` preselects its
// division. `kpi=<kpi id>&checkin=new`: check-in for one KPI of "KPIs to update"; `checkin=all`:
// "Fill all (n)" sequential mode (contract-web.md §C; owner C). KPI and project tasks are created from the KPI (`?task=`) and project (`?new=task`) pages.
const searchSchema = z.object({
  due: z.catch(z._default(z.enum(["today", "overdue", "week", "all"]), "today"), "today"),
  q: searchQuery,
  new: optionalEnum(["task"]),
  division_id: uuid,
  kpi: uuid,
  checkin: optionalEnum(["new", "all"]),
});

export type MyWorkSearch = z.infer<typeof searchSchema>;

export const Route = createFileRoute("/_app/my-work")({
  validateSearch: searchSchema,
  staticData: { title },
  component: MyWorkPage,
});
