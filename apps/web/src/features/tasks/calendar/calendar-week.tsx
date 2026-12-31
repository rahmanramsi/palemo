import { plural } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import { PlusIcon } from "lucide-react";
import { memo } from "react";

import { asStyle, CalendarBar, type CalendarKit } from "@/features/tasks/calendar/calendar-bar";
import { monthOf } from "@/features/tasks/calendar/calendar-dates";
import { columnSpan, type WeekPlan } from "@/features/tasks/calendar/calendar-layout";
import { DayAdd } from "@/features/tasks/calendar/day-add";
import type { Grab } from "@/features/tasks/calendar/use-bar-drag";

export const ADD_LANE = -1;
export const MORE_LANE = 1000;
export const addStop = (date: string) => `add:${date}`;
export const moreStop = (date: string) => `more:${date}`;

const WAITING = [
  [0, 1, 0],
  [2, 4, 0],
  [1, 3, 1],
] as const;

export type Adding = { date: string; low: number; high: number };

function addLane(plan: WeekPlan, column: number, { low, high }: Adding): number {
  const below = plan.segments
    .filter((segment) => segment.to >= column && segment.from <= column + 1)
    .map((segment) => segment.lane + 1);
  return Math.max(low, Math.min(high, Math.max(0, ...below)));
}

export const CalendarWeek = memo(function CalendarWeek({
  plan,
  kit,
  top,
  height,
  month,
  slots,
  waiting,
  current,
  adding,
  canAdd,
  openedDays,
  asked,
  liftedId,
  grab,
  busy,
}: {
  plan: WeekPlan;
  kit: CalendarKit;
  top: number | null;
  height: number | null;
  month: string | null;
  slots: number;
  waiting: boolean;
  current: string | null;
  adding: Adding | null;
  canAdd: boolean;
  openedDays: string;
  asked: string | null;
  liftedId: string | null;
  grab: Grab | null;
  busy: readonly string[];
}) {
  const { t } = useLingui();
  const { week, days, segments, hidden, lanes, open } = plan;
  const { actions, labels, today, weekly } = kit;
  const expanded = open && !weekly;
  const stop = (id: string, column: number, lane: number) => ({
    tabIndex: id === current ? 0 : -1,
    "data-stop": id,
    "data-at": [week, column, column, lane].join(),
    onFocus: () => actions.reach(id),
    onKeyDown: actions.step,
  });
  return (
    <div
      role="row"
      className="cal-week"
      data-week={week}
      aria-busy={waiting || undefined}
      style={top === null ? asStyle({ "--lanes": lanes }) : { top, height: height ?? 0 }}
    >
      {waiting
        ? WAITING.map(([from, to, at]) => (
            <span
              key={`${from}/${at}`}
              className="cal-wait"
              style={asStyle({ ...columnSpan(from, to), "--at": at })}
              aria-hidden="true"
            />
          ))
        : null}
      {days.map((date, column) => {
        const day = labels.day(date);
        const number = Number(date.slice(8));
        const count = hidden[column] ?? 0;
        const more = count > 0 || (expanded && openedDays.includes(date));
        const moreText = expanded
          ? t({ message: "Show less", context: "calendar" })
          : plural(count, { one: "# more", other: "# more" });
        return (
          <div
            key={date}
            role="gridcell"
            className="cal-day"
            data-day={date}
            data-out={month !== null && monthOf(date) !== month ? "" : undefined}
            data-today={date === today || undefined}
          >
            <div className="cal-head">
              <time
                dateTime={date}
                className="cal-number"
                aria-label={date === today ? `${day}, ${t`Today`}` : day}
              >
                {number}
                {number === 1 ? <span className="cal-of">{labels.monthShort(date)}</span> : null}
              </time>
              {canAdd ? (
                <button
                  type="button"
                  className="cal-add"
                  data-add={date}
                  data-on={adding?.date === date || undefined}
                  aria-label={t`Create task, ${day}`}
                  onClick={() => actions.add(date)}
                  {...stop(addStop(date), column, ADD_LANE)}
                >
                  <PlusIcon aria-hidden="true" />
                  <span>{t`Create task`}</span>
                </button>
              ) : null}
            </div>
            {waiting
              ? null
              : segments
                  .filter((segment) => segment.from === column)
                  .toSorted((a, b) => a.lane - b.lane)
                  .map((segment) => (
                    <CalendarBar
                      key={segment.key}
                      segment={segment}
                      week={week}
                      kit={kit}
                      current={segment.key === current}
                      busy={busy.includes(segment.task.id)}
                      lifted={liftedId === segment.task.id ? grab : null}
                      asked={asked === segment.task.id}
                    />
                  ))}
            {more && !waiting ? (
              <button
                type="button"
                className="cal-more"
                style={asStyle({
                  ...columnSpan(column, column),
                  "--at": expanded ? lanes : slots - 1,
                })}
                aria-expanded={expanded}
                aria-label={`${moreText}, ${day}`}
                onClick={() => actions.expand(date, !expanded)}
                {...stop(moreStop(date), column, MORE_LANE)}
              >
                <span>{moreText}</span>
                {expanded ? null : <span>+{count}</span>}
              </button>
            ) : null}
            {adding?.date === date ? (
              <DayAdd
                day={day}
                column={column}
                lane={addLane(plan, column, adding)}
                asked={adding}
                draft={kit.draft}
                onCreate={(title) => actions.create(title, date)}
                onClose={(back) => actions.closeAdd(date, back)}
              />
            ) : null}
          </div>
        );
      })}
    </div>
  );
});
