import { msg } from "@lingui/core/macro";
import { createFileRoute } from "@tanstack/react-router";

import { originSearchParam } from "@/app/navigation-origin";
import { ProjectsPage } from "@/features/projects/components/projects-page";
import {
  type InferSearch,
  listSearchMiddlewares,
  listSearchSchema,
  optionalEnum,
  optionalText,
  uuid,
} from "@/shared/lib/search";

const title = msg`Projects`;

const searchSchema = listSearchSchema({
  status: optionalEnum(["active", "completed", "cancelled"]),
  risk: optionalEnum(["on_track", "at_risk", "late"]),
  division_id: uuid,
  q: optionalText(100),
  from: originSearchParam,
});

export type ProjectsSearch = InferSearch<typeof searchSchema>;

export const Route = createFileRoute("/_app/projects/")({
  validateSearch: searchSchema,
  search: { middlewares: listSearchMiddlewares<ProjectsSearch>() },
  staticData: { title },
  component: ProjectsPage,
});
