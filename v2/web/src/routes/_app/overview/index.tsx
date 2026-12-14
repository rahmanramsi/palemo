import { msg } from "@lingui/core/macro";
import { createFileRoute } from "@tanstack/react-router";
import type { z } from "zod/mini";

import { DashboardOverviewPage } from "@/features/dashboard/components/overview-page";
import { listSearchMiddlewares, listSearchSchema, uuid, yearParam } from "@/shared/lib/search";

const title = msg`Overview`;

// W6 dashboard (J-M1): without `division`, GET /dashboard/overview?year= (admin, manager: every
// division; supervisor: supervised divisions; staff 403). With `division=<id>`, the drill-down
// GET /dashboard/divisions/{id}?year= (unreadable → 404, readable but not allowed → 403).
// A search param rather than a child route keeps the main chunk unchanged. `cursor`/`limit` page the
// divisions table on the client (the response is one bounded array, at most 500 divisions).
const searchSchema = listSearchSchema({
  year: yearParam,
  division: uuid,
});

type OverviewSearch = z.infer<typeof searchSchema>;

export const Route = createFileRoute("/_app/overview/")({
  validateSearch: searchSchema,
  search: { middlewares: listSearchMiddlewares<OverviewSearch>() },
  staticData: { title },
  component: DashboardOverviewPage,
});
