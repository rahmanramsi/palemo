import type { Task } from "@/api/generated/model/task";
import { columnOf, daysOfWeek } from "@/features/tasks/calendar/calendar-dates";

export type Segment = {
  key: string;
  task: Task;
  from: number;
  to: number;
  starts: boolean;
  ends: boolean;
  lane: number;
};

export type WeekPlan = {
  week: number;
  days: readonly string[];
  segments: readonly Segment[];
  hidden: readonly number[];
  lanes: number;
  open: boolean;
};

type DatedTask = Pick<Task, "start_date" | "due_date">;

export const dueOf = (task: DatedTask): string => task.due_date ?? "";
export const startOfTask = (task: DatedTask): string =>
  task.start_date && task.start_date <= dueOf(task) ? task.start_date : dueOf(task);
export const overlaps = (task: DatedTask, from: string, to: string): boolean =>
  task.due_date !== null && startOfTask(task) <= to && dueOf(task) >= from;
export const covers = (task: DatedTask, date: string): boolean => overlaps(task, date, date);

const byId = (a: Task, b: Task) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

export function inCalendarOrder(tasks: readonly Task[]): Task[] {
  return tasks.toSorted(
    (a, b) =>
      startOfTask(a).localeCompare(startOfTask(b)) ||
      dueOf(b).localeCompare(dueOf(a)) ||
      byId(a, b),
  );
}

function stack(segments: readonly Segment[], first: Segment | null, at: number): number {
  const taken: boolean[][] = [];
  const put = (segment: Segment, lane: number) => {
    segment.lane = lane;
    const row = (taken[lane] ??= []);
    for (let day = segment.from; day <= segment.to; day++) row[day] = true;
  };
  if (first) put(first, at);
  for (const segment of segments) {
    if (segment === first) continue;
    let lane = 0;
    while (taken[lane]?.slice(segment.from, segment.to + 1).some(Boolean)) lane++;
    put(segment, lane);
  }
  return taken.length;
}

function loneSegments(segment: Segment, hidden: readonly number[], lane: number): Segment[] {
  const runs: { from: number; to: number }[] = [];
  for (let day = segment.from; day <= segment.to; day++) {
    if (hidden[day] !== 1) continue;
    const run = runs.at(-1);
    if (run?.to === day - 1) run.to = day;
    else runs.push({ from: day, to: day });
  }
  return runs.map(({ from, to }) => ({
    ...segment,
    key: `${segment.key}/${from}`,
    from,
    to,
    lane,
    starts: segment.starts && from === segment.from,
    ends: segment.ends && to === segment.to,
  }));
}

export function planWeek(
  week: number,
  ordered: readonly Task[],
  { slots, open, pinned }: { slots: number; open: boolean; pinned: string | null },
): WeekPlan {
  const days = daysOfWeek(week);
  const monday = days[0]!;
  const sunday = days[6]!;
  const segments = ordered
    .filter((task) => overlaps(task, monday, sunday))
    .map((task): Segment => {
      const start = startOfTask(task);
      const due = dueOf(task);
      return {
        key: `${task.id}/${week}`,
        task,
        from: start <= monday ? 0 : columnOf(start),
        to: due >= sunday ? 6 : columnOf(due),
        starts: start >= monday,
        ends: due <= sunday,
        lane: 0,
      };
    });
  let lanes = stack(segments, null, 0);
  const none = days.map(() => 0);
  if (open) return { week, days, segments, hidden: none, lanes, open };
  const last = slots - 1;
  const kept = segments.find((segment) => segment.task.id === pinned);
  if (kept && kept.lane >= last && last > 0) lanes = stack(segments, kept, last - 1);
  const over = segments.filter((segment) => segment.lane >= last);
  const hidden = none.map((_, day) => over.filter((s) => s.from <= day && s.to >= day).length);
  return {
    week,
    days,
    segments: [
      ...segments.filter((segment) => segment.lane < last),
      ...over.flatMap((segment) => loneSegments(segment, hidden, last)),
    ],
    hidden: hidden.map((count) => (count === 1 ? 0 : count)),
    lanes,
    open,
  };
}

export type Planner = (week: number) => WeekPlan;

export function createPlanner(
  tasks: readonly Task[],
  options: { slots: number; showAll: boolean; openWeeks: readonly number[]; pinned: string | null },
): Planner {
  const { slots, showAll, openWeeks, pinned } = options;
  const plans = new Map<number, WeekPlan>();
  return (week) => {
    const known = plans.get(week);
    if (known) return known;
    const open = showAll || openWeeks.includes(week);
    const plan = planWeek(week, tasks, { slots, open, pinned });
    plans.set(week, plan);
    return plan;
  };
}

const WEEKDAYS = 5;
const WEEKDAY_WIDTHS = 6;
const edge = (column: number) =>
  (Math.min(column, WEEKDAYS) + Math.max(column - WEEKDAYS, 0) / 2) / WEEKDAY_WIDTHS;

export function columnSpan(from: number, to: number): { left: string; width: string } {
  return { left: `${edge(from) * 100}%`, width: `${(edge(to + 1) - edge(from)) * 100}%` };
}

export function movedDates(
  task: DatedTask,
  grab: "move" | "end",
  byDays: number,
  shift: (date: string, days: number) => string,
): { start: string | null; due: string } {
  if (grab === "move") {
    return {
      start: task.start_date && shift(task.start_date, byDays),
      due: shift(dueOf(task), byDays),
    };
  }
  const due = shift(dueOf(task), byDays);
  const first = startOfTask(task);
  return { start: task.start_date, due: due < first ? first : due };
}
