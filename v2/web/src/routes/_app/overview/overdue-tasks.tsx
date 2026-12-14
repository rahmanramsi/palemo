import { msg } from "@lingui/core/macro";
import { createFileRoute } from "@tanstack/react-router";
import type { z } from "zod/mini";

import { OverdueTasksPage } from "@/features/dashboard/components/overdue-tasks-page";
import { listSearchMiddlewares, listSearchSchema, uuid } from "@/shared/lib/search";

const title = msg`Overdue tasks`;

// Level 3 under a division's overview (PLAN §4): every open task of the division past its due date
// (GET /tasks?division_id=&overdue=true, oldest due date first, cursor pagination). The full list
// behind the overview's "Overdue tasks" count and "Most overdue tasks".
const searchSchema = listSearchSchema({ division: uuid });

export const Route = createFileRoute("/_app/overview/overdue-tasks")({
  validateSearch: searchSchema,
  search: { middlewares: listSearchMiddlewares<z.infer<typeof searchSchema>>() },
  staticData: { title },
  component: OverdueTasksPage,
});
