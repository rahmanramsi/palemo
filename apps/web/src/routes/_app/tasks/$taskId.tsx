import { msg } from "@lingui/core/macro";
import { createFileRoute } from "@tanstack/react-router";

import { getGetTaskQueryOptions } from "@/api/generated/endpoints/tasks/tasks";
import { keepNavigationOrigin, originSearchParam } from "@/app/navigation-origin";
import { TaskPage } from "@/features/tasks/components/task-page";
import { isTaskId } from "@/features/tasks/queries";
import { preloadSafeMarkdown } from "@/shared/lib/lazy-safe-markdown";
import { type InferSearch, optionalEnum, searchObject, uuid } from "@/shared/lib/search";

const title = msg`Task`;

const searchSchema = searchObject({
  activity: optionalEnum(["open"]),
  comment: uuid,
  from: originSearchParam,
});

export const Route = createFileRoute("/_app/tasks/$taskId")({
  validateSearch: searchSchema,
  search: { middlewares: [keepNavigationOrigin<InferSearch<typeof searchSchema>>()] },
  loader: ({ context, params }) => {
    preloadSafeMarkdown();
    if (isTaskId(params.taskId)) {
      void context.queryClient.prefetchQuery(getGetTaskQueryOptions(params.taskId));
    }
  },
  staticData: { title },
  component: TaskPage,
});
