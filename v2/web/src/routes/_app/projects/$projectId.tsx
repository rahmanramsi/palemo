import { msg } from "@lingui/core/macro";
import { createFileRoute } from "@tanstack/react-router";

import { keepNavigationOrigin, originSearchParam } from "@/app/navigation-origin";
import { ProjectDetailPage } from "@/features/projects/components/project-detail-page";
import {
  type InferSearch,
  listSearchMiddlewares,
  listSearchSchema,
  optionalEnum,
  searchQuery,
} from "@/shared/lib/search";

const title = msg`Project`;

const searchSchema = listSearchSchema({
  activity: optionalEnum(["open"]),
  q: searchQuery,
  tasks: optionalEnum(["all"]),
  view: optionalEnum(["board"]),
  rejected: optionalEnum(["show"]),
  people: optionalEnum(["edit"]),
  new: optionalEnum(["task"]),
  from: originSearchParam,
});

export type ProjectSearch = InferSearch<typeof searchSchema>;

export const Route = createFileRoute("/_app/projects/$projectId")({
  validateSearch: searchSchema,
  search: {
    middlewares: [...listSearchMiddlewares<ProjectSearch>(), keepNavigationOrigin<ProjectSearch>()],
  },
  staticData: { title },
  component: ProjectDetailPage,
});
