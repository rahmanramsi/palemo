import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";

import type { ProjectTimelineGroup } from "@/api/generated/model/projectTimelineGroup";
import { monthOf } from "@/features/tasks/calendar/calendar-dates";
import { monthTitle, useCalendarLabels } from "@/features/tasks/calendar/calendar-labels";
import { periodCells, type TimeCell } from "@/features/projects/timeline/timeline-dates";
import { dateAt, type TimelineScale } from "@/features/projects/timeline/timeline-days";
import { taskStatusLabels } from "@/shared/display/task-status";
import { useFormat } from "@/shared/lib/format";

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatter(locale: string, options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  const key = `${locale}|${JSON.stringify(options)}`;
  const known = formatters.get(key);
  if (known) return known;
  const made = new Intl.DateTimeFormat(locale, { ...options, timeZone: "UTC" });
  formatters.set(key, made);
  return made;
}

const utc = (day: number) => new Date(`${dateAt(day)}T00:00:00Z`);

export function shortRange(locale: string, from: number, to: number): string {
  const date = formatter(locale, { day: "numeric", month: "short" });
  const [first, last] = [utc(from), utc(to)];
  return first.getUTCFullYear() === last.getUTCFullYear()
    ? date.formatRange(first, last)
    : `${date.format(first)} – ${date.format(last)}`;
}

export function weekRange(locale: string, { from, to }: TimeCell): string {
  const last = to - 1;
  if (monthOf(dateAt(from)) !== monthOf(dateAt(last))) return shortRange(locale, from, last);
  const day = formatter(locale, { day: "numeric" });
  return `${day.format(utc(from))}–${day.format(utc(last))}`;
}

export function useTimelineLabels(today: string) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const format = useFormat();
  const locale = i18n.locale;
  const task = useCalendarLabels(today, false);

  const period = (scale: TimelineScale, { from }: TimeCell): string => {
    const date = dateAt(from);
    if (scale !== "quarter") return monthTitle(locale, monthOf(date));
    const quarter = Math.ceil(Number(date.slice(5, 7)) / 3);
    const year = date.slice(0, 4);
    return t`Q${quarter} ${year}`;
  };
  const unit = (scale: TimelineScale, cell: TimeCell): string => {
    if (scale === "month") return weekRange(locale, cell);
    if (scale === "quarter") return formatter(locale, { month: "long" }).format(utc(cell.from));
    const weekday = formatter(locale, { weekday: "short" }).format(utc(cell.from));
    return `${weekday} ${formatter(locale, { day: "numeric" }).format(utc(cell.from))}`;
  };
  return {
    task,
    period,
    unit,
    at: (scale: TimelineScale, day: number) => period(scale, periodCells(scale, day, day + 1)[0]!),
    range: (from: number, to: number) => shortRange(locale, from, to),
    date: format.date,
    group: ({ status, assignee }: ProjectTimelineGroup): string =>
      status ? i18n._(taskStatusLabels[status]) : (assignee?.name ?? t`No PIC`),
  };
}

export type TimelineLabels = ReturnType<typeof useTimelineLabels>;
