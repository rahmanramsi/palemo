import { msg } from "@lingui/core/macro";
import { createFileRoute, redirect } from "@tanstack/react-router";

import { TaskStatus } from "@/api/generated/model/taskStatus";
import { keepNavigationOrigin, originSearchParam } from "@/app/navigation-origin";
import { ProjectDetailPage } from "@/features/projects/components/project-detail-page";
import { timelineDateParam, timelineScales } from "@/features/projects/timeline/timeline-days";
import { picParam, taskDueValues, taskSortValues } from "@/features/tasks/filters/filter-model";
import { safeMarkdownReady } from "@/shared/lib/lazy-safe-markdown";
import {
  type InferSearch,
  listSearchMiddlewares,
  listSearchSchema,
  optionalEnum,
  searchQuery,
  uuid,
} from "@/shared/lib/search";

const title = msg`Project`;

const searchSchema = listSearchSchema({
  activity: optionalEnum(["open"]),
  q: searchQuery,
  tasks: optionalEnum(["all"]),
  view: optionalEnum(["board", "timeline"]),
  scale: optionalEnum(timelineScales),
  group: optionalEnum(["pic"]),
  date: timelineDateParam,
  rejected: optionalEnum(["show"]),
  label: uuid,
  pic: picParam,
  due: optionalEnum(taskDueValues),
  status: optionalEnum(TaskStatus),
  sort: optionalEnum(taskSortValues),
  people: optionalEnum(["edit"]),
  new: optionalEnum(["task"]),
  task: uuid,
  from: originSearchParam,
});

export type ProjectSearch = InferSearch<typeof searchSchema>;

export const Route = createFileRoute("/_app/projects/$projectId")({
  validateSearch: searchSchema,
  search: {
    middlewares: [...listSearchMiddlewares<ProjectSearch>(), keepNavigationOrigin<ProjectSearch>()],
  },
  beforeLoad: ({ search }) => {
    if (search.task) {
      throw redirect({
        to: "/tasks/$taskId",
        params: { taskId: search.task },
        search: { from: "projects" },
        replace: true,
      });
    }
  },
  loader: () => safeMarkdownReady(),
  staticData: { title },
  component: ProjectDetailPage,
});
