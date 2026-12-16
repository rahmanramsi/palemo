import { msg } from "@lingui/core/macro";
import { createFileRoute } from "@tanstack/react-router";

import { keepNavigationOrigin, originSearchParam } from "@/app/navigation-origin";
import { TaskPage } from "@/features/tasks/components/task-page";
import { type InferSearch, optionalEnum, searchObject, uuid } from "@/shared/lib/search";

const title = msg`Task`;

const searchSchema = searchObject({
  activity: optionalEnum(["open"]),
  comment: uuid,
  edit: optionalEnum(["details", "planning", "reviewer"]),
  from: originSearchParam,
});

export const Route = createFileRoute("/_app/tasks/$taskId")({
  validateSearch: searchSchema,
  search: { middlewares: [keepNavigationOrigin<InferSearch<typeof searchSchema>>()] },
  staticData: { title },
  component: TaskPage,
});
