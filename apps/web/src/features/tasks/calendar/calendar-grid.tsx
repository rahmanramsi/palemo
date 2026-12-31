import type { FocusEvent } from "react";

import { asStyle, type CalendarKit } from "@/features/tasks/calendar/calendar-bar";
import { columnOf, daysOfWeek, monthOf, weekNo } from "@/features/tasks/calendar/calendar-dates";
import type { Planner, WeekPlan } from "@/features/tasks/calendar/calendar-layout";
import {
  addStop,
  CalendarWeek,
  moreStop,
  type Adding,
} from "@/features/tasks/calendar/calendar-week";
import type { Geometry } from "@/features/tasks/calendar/month-scroll";
import type { Lifted } from "@/features/tasks/calendar/use-bar-drag";

export function CalendarGrid({
  weeks,
  planner,
  geometry,
  rest,
  kit,
  heading,
  month,
  slots,
  isWaiting,
  cursor,
  expanded,
  adding,
  canAdd,
  asked,
  lifted,
  busy,
  onFocusWeek,
}: {
  weeks: readonly number[];
  planner: Planner;
  geometry: Geometry | null;
  rest: { month: string | null; first: number; last: number };
  kit: CalendarKit;
  heading: string;
  month: string | null;
  slots: number;
  isWaiting: (week: number) => boolean;
  cursor: string | null;
  expanded: readonly string[];
  adding: Adding | null;
  canAdd: boolean;
  asked: string | null;
  lifted: Lifted | null;
  busy: readonly string[];
  onFocusWeek: (week: number | null) => void;
}) {
  const { labels, today, weekly } = kit;
  const thisWeek = weekNo(today);
  const stopsOf = (plan: WeekPlan) => [
    ...(isWaiting(plan.week) ? [] : plan.segments.map((segment) => segment.key)),
    ...plan.days.flatMap((date, column) => [
      ...(canAdd ? [addStop(date)] : []),
      ...(plan.hidden[column] || (!weekly && expanded.includes(date)) ? [moreStop(date)] : []),
    ]),
  ];
  const stops = new Set(weeks.flatMap((at) => stopsOf(planner(at))));
  const seesToday = weeks.includes(thisWeek) && thisWeek >= rest.first && thisWeek <= rest.last;
  const todayColumn = columnOf(today);
  const firstToday = seesToday
    ? planner(thisWeek)
        .segments.filter(({ from, to }) => from <= todayColumn && to >= todayColumn)
        .toSorted((a, b) => a.lane - b.lane)[0]?.key
    : undefined;
  const restDays = daysOfWeek(rest.first);
  const openingDay = seesToday
    ? today
    : (restDays.find((date) => monthOf(date) === rest.month) ?? restDays[0]!);
  const current =
    [cursor, firstToday, addStop(openingDay)].find((id) => id && stops.has(id)) ??
    [...stops][0] ??
    null;

  return (
    <div
      role="grid"
      aria-label={heading}
      aria-rowcount={geometry ? -1 : undefined}
      onFocus={(e: FocusEvent<HTMLElement>) => {
        const row = e.target.closest<HTMLElement>("[data-week]");
        onFocusWeek(geometry && row ? Number(row.dataset["week"]) : null);
      }}
      onBlur={(e: FocusEvent<HTMLElement>) => {
        if (document.activeElement !== e.target) onFocusWeek(null);
      }}
    >
      <div className="cal-weekdays" role="row" data-weekdays="">
        {labels.weekdays.map(({ short, long }) => (
          <span key={long} role="columnheader" aria-label={long}>
            {short}
          </span>
        ))}
      </div>
      <div
        className="cal-grid"
        role="rowgroup"
        style={
          geometry
            ? asStyle({ height: geometry.total, "--day-h": `${geometry.size?.day ?? 0}px` })
            : undefined
        }
      >
        {weeks.map((at) => {
          const plan = planner(at);
          const ids = plan.segments.map((segment) => segment.task.id);
          const addingHere = adding && weekNo(adding.date) === at ? adding : null;
          return (
            <CalendarWeek
              key={at}
              plan={plan}
              kit={kit}
              top={geometry?.topOf(at) ?? null}
              height={geometry?.heightOf(at) ?? null}
              month={month}
              slots={slots}
              waiting={isWaiting(at)}
              current={current && (stopsOf(plan).includes(current) ? current : null)}
              adding={addingHere}
              canAdd={canAdd}
              openedDays={expanded.filter((date) => weekNo(date) === at).join()}
              asked={asked && ids.includes(asked) ? asked : null}
              liftedId={lifted && ids.includes(lifted.task.id) ? lifted.task.id : null}
              grab={lifted?.grab ?? null}
              busy={busy}
            />
          );
        })}
      </div>
    </div>
  );
}
