import { msg } from "@lingui/core/macro";
import { createFileRoute } from "@tanstack/react-router";

import { picParam, taskDueValues } from "@/features/tasks/filters/filter-model";
import { TasksPage } from "@/features/tasks/team/tasks-page";
import {
  type InferSearch,
  optionalEnum,
  searchObject,
  searchQuery,
  uuid,
} from "@/shared/lib/search";

const title = msg`Tasks`;

const searchSchema = searchObject({
  q: searchQuery,
  due: optionalEnum(taskDueValues),
  pic: picParam,
  label: uuid,
  project: uuid,
  division: uuid,
  rejected: optionalEnum(["show"]),
  new: optionalEnum(["task"]),
  division_id: uuid,
  task: uuid,
});

export type TasksSearch = InferSearch<typeof searchSchema>;

export const Route = createFileRoute("/_app/tasks/")({
  validateSearch: searchSchema,
  staticData: { title },
  component: TasksPage,
});
