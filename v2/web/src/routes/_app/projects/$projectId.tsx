import { msg } from "@lingui/core/macro";
import { createFileRoute } from "@tanstack/react-router";
import type { z } from "zod/mini";

import { ProjectDetailPage } from "@/features/projects/components/project-detail-page";
import {
  listSearchMiddlewares,
  listSearchSchema,
  optionalEnum,
  searchQuery,
} from "@/shared/lib/search";

const title = msg`Project`;

// cursor/limit page the project's tasks; `q` searches their titles (GET /tasks `q`, ≤ 200).
// URL-driven overlays (UX §8.2): `people=edit` (members/reviewers sheet), `new=task` (add a task to
// this project). Editing the project has its own route, /projects/$projectId/edit (F-r3-029).
const searchSchema = listSearchSchema({
  q: searchQuery,
  // `tasks=all`: the full, searchable and paged task list instead of the first 10 (D-12).
  tasks: optionalEnum(["all"]),
  people: optionalEnum(["edit"]),
  new: optionalEnum(["task"]),
});

export type ProjectSearch = z.infer<typeof searchSchema>;

export const Route = createFileRoute("/_app/projects/$projectId")({
  validateSearch: searchSchema,
  search: { middlewares: listSearchMiddlewares<ProjectSearch>() },
  staticData: { title },
  component: ProjectDetailPage,
});
