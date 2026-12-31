import type { Task } from "@/api/generated/model/task";
import { monthAfter, mondayOf, monthOf } from "@/features/tasks/calendar/calendar-dates";
import { dueOf, movedDates, startOfTask } from "@/features/tasks/calendar/calendar-layout";
import {
  clampDay,
  dateAt,
  dayNo,
  type TimelineScale,
} from "@/features/projects/timeline/timeline-days";
import { addDays } from "@/shared/lib/org-date";

export type TimelineGrab = "move" | "start" | "end";
export type TimelineDates = { start: string | null; due: string };

export const DAY_WIDTH: Readonly<Record<TimelineScale, number>> = {
  week: 48,
  month: 16,
  quarter: 6,
};
export const NEW_TASK_DAYS = 5;
export const HALF_CANVAS_DAYS = 157 * 7;

const QUARTER_MONTHS = 3;

export const mondayNo = (day: number): number => dayNo(mondayOf(dateAt(day)));

function periodStart(scale: TimelineScale, day: number, by = 0): number {
  const date = dateAt(day);
  if (scale === "week") return mondayNo(day) + by * 7;
  const month = monthOf(date);
  if (scale === "month") return dayNo(`${monthAfter(month, by)}-01`);
  const intoQuarter = (Number(month.slice(5)) - 1) % QUARTER_MONTHS;
  return dayNo(`${monthAfter(month, by * QUARTER_MONTHS - intoQuarter)}-01`);
}

export function turnedDay(scale: TimelineScale, day: number, by: 1 | -1): number {
  if (by > 0) return clampDay(periodStart(scale, day, 1));
  const start = periodStart(scale, day);
  return clampDay(start < day ? start : periodStart(scale, day, -1));
}

export type TimeCell = { from: number; to: number };

function cells(scale: TimelineScale, from: number, to: number): TimeCell[] {
  const found: TimeCell[] = [];
  for (let start = periodStart(scale, from); start < to;) {
    const next = periodStart(scale, start, 1);
    found.push({ from: start, to: next });
    start = next;
  }
  return found;
}

export const periodCells = (scale: TimelineScale, from: number, to: number): TimeCell[] =>
  cells(scale === "quarter" ? "quarter" : "month", from, to);

export function unitCells(scale: TimelineScale, from: number, to: number): TimeCell[] {
  if (scale === "week") {
    return Array.from({ length: Math.max(0, to - from) }, (_, i) => ({
      from: from + i,
      to: from + i + 1,
    }));
  }
  return cells(scale === "month" ? "week" : "month", from, to);
}

type DatedTask = Pick<Task, "start_date" | "due_date">;

export function aimedDates(task: DatedTask, grab: TimelineGrab, byDays: number): TimelineDates {
  if (grab === "start") {
    const due = dueOf(task);
    const moved = addDays(startOfTask(task), byDays);
    const start = moved > due ? due : moved;
    return { start: task.start_date === null && start === due ? null : start, due };
  }
  const next = movedDates(task, grab, byDays, addDays);
  const stretched = grab === "end" && task.start_date === null && next.due > dueOf(task);
  return stretched ? { start: dueOf(task), due: next.due } : next;
}

export function datesFromDay(task: DatedTask, day: string): TimelineDates {
  return { start: task.start_date && task.start_date <= day ? task.start_date : null, due: day };
}

const NEAR_TODAY_DAYS = 30;

export function landingDay(
  today: number,
  first: string | null,
  last: string | null,
): number | null {
  if (!first || !last) return null;
  const near = today >= dayNo(first) - NEAR_TODAY_DAYS && today <= dayNo(last) + NEAR_TODAY_DAYS;
  return near ? null : clampDay(dayNo(first));
}
