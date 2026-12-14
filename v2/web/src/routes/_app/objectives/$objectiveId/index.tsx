import { msg } from "@lingui/core/macro";
import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/mini";

import { ObjectivePage } from "@/features/objectives/components/objective-page";
import { optionalEnum, uuid } from "@/shared/lib/search";

const title = msg`Objective`;

// `from=overview`: still accepted from older links (dashboard); it no longer changes the page:
// actions follow the response's permissions, the breadcrumb follows the hierarchy (D-19, D-28).
// Overlays: `edit=objective`, `people=edit` (members and reviewers sheet), `actual=<kpi id>`
// (update actual), `task=<kpi id>` (add a task under that KPI). `kpis=all`: every KPI instead of
// the first 10 (D-12). `kpi=<kpi id>&checkin=new`: "Add check-in" from a KPI card (PLAN §4,
// contract-web.md §B; owner B).
const searchSchema = z.object({
  from: optionalEnum(["overview"]),
  edit: optionalEnum(["objective"]),
  people: optionalEnum(["edit"]),
  actual: uuid,
  task: uuid,
  kpis: optionalEnum(["all"]),
  kpi: uuid,
  checkin: optionalEnum(["new"]),
});

export const Route = createFileRoute("/_app/objectives/$objectiveId/")({
  validateSearch: searchSchema,
  staticData: { title },
  component: ObjectivePage,
});
