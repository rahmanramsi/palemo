import { msg } from "@lingui/core/macro";
import { createFileRoute, redirect } from "@tanstack/react-router";

import { monthParam } from "@/features/tasks/calendar/calendar-dates";
import { calendarEntrySearch } from "@/features/tasks/calendar/calendar-session";
import { picParam, taskDueValues } from "@/features/tasks/filters/filter-model";
import { TasksPage } from "@/features/tasks/team/tasks-page";
import { modeToRestore, taskModeValues } from "@/features/tasks/team/task-view-mode";
import { taskViewParamValues } from "@/features/tasks/work-views/model";
import { todayInZone } from "@/shared/lib/org-date";
import {
  type InferSearch,
  isoDate,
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
  week: isoDate,
  month: monthParam,
  since: isoDate,
  day: isoDate,
  new: optionalEnum(["task"]),
  task: uuid,
});

export type TasksSearch = InferSearch<typeof searchSchema>;

export const Route = createFileRoute("/_app/tasks/")({
  validateSearch: searchSchema,
  beforeLoad: ({ search, location, cause }) => {
    if (search.task) {
      throw redirect({
        to: "/tasks/$taskId",
        params: { taskId: search.task },
        search: { from: "tasks" },
        replace: true,
      });
    }
    const restored = modeToRestore(search.mode, location.state);
    const mode = restored ?? search.mode;
    const place =
      mode === "calendar" && !search.week && !search.month
        ? calendarEntrySearch(cause === "stay", todayInZone())
        : null;
    if (restored || place) {
      throw redirect({ to: "/tasks", search: { ...search, ...place, mode }, replace: true });
    }
  },
  staticData: { title },
  component: TasksPage,
});
