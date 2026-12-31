import { msg } from "@lingui/core/macro";
import { createFileRoute, redirect } from "@tanstack/react-router";

import { picParam, taskDueValues } from "@/features/tasks/filters/filter-model";
import { TasksPage } from "@/features/tasks/team/tasks-page";
import { modeToRestore, taskModeValues } from "@/features/tasks/team/task-view-mode";
import { taskViewParamValues } from "@/features/tasks/work-views/model";
import {
  type InferSearch,
  optionalEnum,
  searchObject,
  searchQuery,
  uuid,
} from "@/shared/lib/search";

const title = msg`Tasks`;

const searchSchema = searchObject({
  view: optionalEnum(taskViewParamValues),
  mode: optionalEnum(taskModeValues),
  q: searchQuery,
  due: optionalEnum(taskDueValues),
  pic: picParam,
  label: uuid,
  project: uuid,
  rejected: optionalEnum(["show"]),
  new: optionalEnum(["task"]),
  task: uuid,
});

export type TasksSearch = InferSearch<typeof searchSchema>;

export const Route = createFileRoute("/_app/tasks/")({
  validateSearch: searchSchema,
  beforeLoad: ({ search, location }) => {
    if (search.task) {
      throw redirect({
        to: "/tasks/$taskId",
        params: { taskId: search.task },
        search: { from: "tasks" },
        replace: true,
      });
    }
    const mode = modeToRestore(search.mode, location.state);
    if (mode) throw redirect({ to: "/tasks", search: { ...search, mode }, replace: true });
  },
  staticData: { title },
  component: TasksPage,
});
