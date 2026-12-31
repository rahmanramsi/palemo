import { plural } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import { Link } from "@tanstack/react-router";
import { CircleAlertIcon, EllipsisIcon, ListTreeIcon } from "lucide-react";
import { useRef } from "react";

import type { Task } from "@/api/generated/model/task";
import { isMenuKey, type CalendarKit } from "@/features/tasks/calendar/calendar-bar";
import { monthOf } from "@/features/tasks/calendar/calendar-dates";
import { dayStep } from "@/features/tasks/calendar/calendar-keys";
import { isLateOn, toneOf } from "@/features/tasks/calendar/calendar-labels";
import { covers } from "@/features/tasks/calendar/calendar-layout";
import { BarPics } from "@/features/tasks/calendar/calendar-marks";
import { SkeletonBlock } from "@/shared/async/skeletons";
import { isPlainClick } from "@/shared/lib/plain-click";

function DayRow({ task, kit, asked }: { task: Task; kit: CalendarKit; asked: boolean }) {
  const { t } = useLingui();
  const { actions, labels, today, own } = kit;
  const title = task.title;
  const facts = [labels.overdue(task), labels.status(task), labels.dates(task)]
    .filter((fact) => fact !== null)
    .join(", ");
  return (
    <li
      className="cal-row"
      data-tone={toneOf(task, today)}
      data-task={task.id}
      data-seg={`${task.id}/0`}
      onPointerDown={(e) => {
        if (!(e.target instanceof Element) || !e.target.closest(".cal-row-hit")) return;
        actions.grab(e.nativeEvent, e.currentTarget, task, false);
      }}
      onContextMenu={(e) => {
        e.preventDefault();
        if (!actions.isPressing()) actions.ask(task, e.currentTarget);
      }}
    >
      <Link
        to="/tasks/$taskId"
        params={{ taskId: task.id }}
        state={kit.cardState}
        draggable={false}
        className="cal-row-hit"
        data-card={task.id}
        aria-label={labels.name(task)}
        onClick={(e) => {
          if (actions.takeSwallowedClick(e.detail)) e.preventDefault();
          else if (isPlainClick(e)) actions.open(task.id, null);
        }}
        onKeyDown={(e) => {
          if (!isMenuKey(e)) return;
          e.preventDefault();
          actions.ask(task, e.currentTarget);
        }}
      >
        <span className="min-w-0 flex-1">
          <span className="cal-row-title">{title}</span>
          <span className="cal-fact">
            {isLateOn(task, today) ? (
              <CircleAlertIcon className="cal-icon" aria-hidden="true" />
            ) : null}
            <span>{facts}</span>
          </span>
          {task.parent ? (
            <span className="cal-fact">
              <ListTreeIcon className="cal-icon" aria-hidden="true" />
              <span className="truncate">{task.parent.title}</span>
            </span>
          ) : null}
        </span>
        {own ? null : <BarPics task={task} />}
      </Link>
      <button
        type="button"
        className="cal-menu"
        aria-label={t`Actions for ${title}`}
        aria-haspopup="menu"
        aria-expanded={asked}
        onClick={(e) => actions.ask(task, e.currentTarget)}
      >
        <EllipsisIcon aria-hidden="true" />
      </button>
    </li>
  );
}

export function PhoneMonth({
  days,
  day,
  month,
  heading,
  tasks,
  waiting,
  emptyText,
  kit,
  asked,
  onDay,
}: {
  days: readonly string[];
  day: string;
  month: string | null;
  heading: string;
  tasks: readonly Task[];
  waiting: boolean;
  emptyText: string;
  kit: CalendarKit;
  asked: string | null;
  onDay: (date: string) => void;
}) {
  const miniRef = useRef<HTMLDivElement>(null);
  const { labels, today } = kit;
  const on = (date: string) => tasks.filter((task) => covers(task, date));
  const shown = on(day);
  const countText = (list: readonly Task[]) => {
    const late = list.filter((task) => isLateOn(task, today)).length;
    const all = plural(list.length, { one: "# task", other: "# tasks" });
    const lateText = plural(late, { one: "# overdue", other: "# overdue" });
    return late > 0 ? `${all}, ${lateText}` : all;
  };
  return (
    <>
      <div className="cal-weekdays" aria-hidden="true">
        {labels.weekdays.map(({ short }) => (
          <span key={short}>{short}</span>
        ))}
      </div>
      <div
        ref={miniRef}
        className="cal-mini"
        role="group"
        aria-label={heading}
        onKeyDown={(e) => {
          const step = dayStep(e);
          if (!step) return;
          e.preventDefault();
          const next = days[days.indexOf(day) + step];
          if (!next) return;
          onDay(next);
          miniRef.current?.querySelector<HTMLElement>(`[data-day="${next}"]`)?.focus();
        }}
      >
        {days.map((date) => {
          const list = on(date);
          return (
            <button
              key={date}
              type="button"
              data-day={date}
              data-out={month !== null && monthOf(date) !== month ? "" : undefined}
              data-today={date === today || undefined}
              aria-current={date === today ? "date" : undefined}
              aria-pressed={date === day}
              tabIndex={date === day ? 0 : -1}
              aria-label={waiting ? labels.day(date) : `${labels.day(date)}, ${countText(list)}`}
              onClick={() => onDay(date)}
            >
              <span className="cal-number">{Number(date.slice(8))}</span>
              <span
                className="cal-dot"
                data-on={list.length > 0 || undefined}
                data-late={
                  list.some((task) => task.due_date === date && isLateOn(task, today)) || undefined
                }
              />
            </button>
          );
        })}
      </div>
      <section aria-label={labels.dayLong(day)} aria-busy={waiting || undefined}>
        <h3 className="cal-day-title">{labels.dayLong(day)}</h3>
        {waiting ? (
          <div className="cal-list">
            <SkeletonBlock className="h-16" />
            <SkeletonBlock className="h-16" />
          </div>
        ) : shown.length > 0 ? (
          <ul className="cal-list">
            {shown.map((task) => (
              <DayRow key={task.id} task={task} kit={kit} asked={asked === task.id} />
            ))}
          </ul>
        ) : (
          <p className="px-4 py-3 text-sm text-muted-foreground">{emptyText}</p>
        )}
      </section>
    </>
  );
}
