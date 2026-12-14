import { msg } from "@lingui/core/macro";
import { createFileRoute } from "@tanstack/react-router";
import type { z } from "zod/mini";

import { ProjectsPage } from "@/features/projects/components/projects-page";
import {
  listSearchMiddlewares,
  listSearchSchema,
  optionalEnum,
  optionalText,
  uuid,
} from "@/shared/lib/search";

const title = msg`Projects`;

// Filters per contract (GET /projects): q (name, 1–100), status, risk, division_id.
const searchSchema = listSearchSchema({
  status: optionalEnum(["active", "completed", "cancelled"]),
  risk: optionalEnum(["on_track", "at_risk", "late"]),
  division_id: uuid,
  q: optionalText(100),
});

export type ProjectsSearch = z.infer<typeof searchSchema>;

export const Route = createFileRoute("/_app/projects/")({
  validateSearch: searchSchema,
  search: { middlewares: listSearchMiddlewares<ProjectsSearch>() },
  staticData: { title },
  component: ProjectsPage,
});
