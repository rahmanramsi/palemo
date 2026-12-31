import { plural } from "@lingui/core/macro";
import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";

import type { Task } from "@/api/generated/model/task";
import { mondayAt } from "@/features/tasks/calendar/calendar-dates";
import { startOfTask } from "@/features/tasks/calendar/calendar-layout";
import { isClosedStatus } from "@/features/tasks/labels";
import { orderedPics } from "@/shared/display/pic-avatars";
import { taskStatusLabels } from "@/shared/display/task-status";
import { useFormat } from "@/shared/lib/format";
import { addDays, daysBetween } from "@/shared/lib/org-date";

const MONDAY = "2024-01-01";
const formatters = new Map<string, Intl.DateTimeFormat>();

function formatter(locale: string, options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  const key = `${locale}|${JSON.stringify(options)}`;
  const known = formatters.get(key);
  if (known) return known;
  const made = new Intl.DateTimeFormat(locale, { ...options, timeZone: "UTC" });
  formatters.set(key, made);
  return made;
}

const utc = (date: string) => new Date(`${date}T00:00:00Z`);
const weekDates = Array.from({ length: 7 }, (_, i) => addDays(MONDAY, i));

export const isLateOn = (task: Pick<Task, "due_date" | "status">, today: string): boolean =>
  task.due_date !== null && task.due_date < today && !isClosedStatus(task.status);

export type BarTone = "late" | "info" | "warning" | "neutral";

export function toneOf(task: Pick<Task, "due_date" | "status">, today: string): BarTone {
  if (isLateOn(task, today)) return "late";
  if (task.status === "blocked") return "warning";
  return task.status === "in_progress" || task.status === "review" ? "info" : "neutral";
}

export function monthTitle(locale: string, month: string): string {
  return formatter(locale, { month: "long", year: "numeric" }).format(utc(`${month}-01`));
}

export function weekTitle(locale: string, week: number): string {
  const monday = mondayAt(week);
  return formatter(locale, { day: "numeric", month: "long", year: "numeric" }).formatRange(
    utc(monday),
    utc(addDays(monday, 6)),
  );
}

export function useCalendarLabels(today: string, own: boolean) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const format = useFormat();
  const locale = i18n.locale;

  const day = (date: string) =>
    formatter(locale, { day: "numeric", month: "long" }).format(utc(date));
  const overdue = (task: Task) => {
    if (!isLateOn(task, today) || !task.due_date) return null;
    const late = daysBetween(task.due_date, today);
    return plural(late, { one: "Overdue by # day", other: "Overdue by # days" });
  };
  const status = (task: Task) => i18n._(taskStatusLabels[task.status]);
  const facts = (task: Task): string[] => {
    const parent = task.parent?.title;
    const names = orderedPics(task.assignees)
      .map((person) => person.name)
      .join(", ");
    return [
      task.title,
      status(task),
      parent ? t`Sub-task of ${parent}` : null,
      overdue(task),
      own ? null : names ? t`PIC: ${names}` : t`No PIC`,
    ].filter((fact) => fact !== null);
  };
  const dates = (task: Task) => {
    const start = startOfTask(task);
    const due = task.due_date ?? "";
    return start === due ? format.date(due) : format.dateRange(start, due);
  };
  return {
    month: (month: string) => monthTitle(locale, month),
    monthShort: (date: string) => formatter(locale, { month: "short" }).format(utc(date)),
    week: (week: number) => weekTitle(locale, week),
    day,
    dayLong: (date: string) =>
      formatter(locale, { weekday: "long", day: "numeric", month: "long" }).format(utc(date)),
    weekdays: weekDates.map((date) => ({
      short: formatter(locale, { weekday: "short" }).format(utc(date)),
      long: formatter(locale, { weekday: "long" }).format(utc(date)),
    })),
    overdue,
    status,
    facts,
    dates,
    name: (task: Task) => [...facts(task), dates(task)].join(", "),
    tooltip: (task: Task) => [...facts(task), dates(task)].join("\n"),
  };
}

export type CalendarLabels = ReturnType<typeof useCalendarLabels>;
