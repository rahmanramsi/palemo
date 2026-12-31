import { useLingui } from "@lingui/react/macro";
import { Link } from "@tanstack/react-router";
import { CheckIcon, EllipsisIcon } from "lucide-react";
import type { CSSProperties, KeyboardEvent } from "react";

import type { Task } from "@/api/generated/model/task";
import type { AddDraftStore } from "@/features/tasks/calendar/add-draft";
import { toneOf, type CalendarLabels } from "@/features/tasks/calendar/calendar-labels";
import { columnSpan, type Segment } from "@/features/tasks/calendar/calendar-layout";
import { BarMarks } from "@/features/tasks/calendar/calendar-marks";
import type { Grab } from "@/features/tasks/calendar/use-bar-drag";
import {
  canMoveDates,
  finishActionOf,
  type FinishAction,
} from "@/features/tasks/calendar/use-calendar-changes";
import type { openedFromBoard } from "@/features/tasks/opened-from";
import { isPlainClick } from "@/shared/lib/plain-click";

export type MenuPlace = Element | { x: number; y: number };

export type CalendarActions = {
  open: (taskId: string, segment: string | null) => void;
  grab: (event: PointerEvent, bar: HTMLElement, task: Task, movable: boolean) => void;
  takeSwallowedClick: (clicks: number) => boolean;
  isPressing: () => boolean;
  ask: (task: Task, place: MenuPlace) => void;
  finish: (task: Task, action: FinishAction) => void;
  step: (event: KeyboardEvent<HTMLElement>) => void;
  reach: (stop: string) => void;
  add: (date: string) => void;
  create: (title: string, date: string) => Promise<boolean>;
  closeAdd: (date: string, back: boolean) => void;
  expand: (date: string, open: boolean) => void;
};

export type CalendarKit = {
  actions: CalendarActions;
  draft: AddDraftStore;
  labels: CalendarLabels;
  today: string;
  own: boolean;
  weekly: boolean;
  viewerId: string | undefined;
  cardState: ReturnType<typeof openedFromBoard>;
};

export const asStyle = (values: Record<string, string | number>) => values as CSSProperties;

export const isMenuKey = (event: KeyboardEvent) =>
  event.key === "ContextMenu" || (event.key === "F10" && event.shiftKey);

export function CalendarBar({
  segment,
  week,
  kit,
  current,
  busy,
  lifted,
  asked,
}: {
  segment: Segment;
  week: number;
  kit: CalendarKit;
  current: boolean;
  busy: boolean;
  lifted: Grab | null;
  asked: boolean;
}) {
  const { t } = useLingui();
  const { key, task, from, to, starts, ends, lane } = segment;
  const { actions, labels, today, own, weekly } = kit;
  const movable = canMoveDates(task) && !busy;
  const finish = finishActionOf(task, kit.viewerId);
  const title = task.title;
  const finishLabel = finish === "submit" ? t`Submit for review` : t`Mark done`;
  const sizable = ends && movable && task.start_date !== null;
  const tab = current ? 0 : -1;
  return (
    <div
      className="cal-bar"
      data-seg={key}
      data-task={task.id}
      data-tone={toneOf(task, today)}
      data-starts={starts || undefined}
      data-ends={ends || undefined}
      data-check={finish ? "" : undefined}
      data-sizable={sizable || undefined}
      data-lifted={lifted ?? undefined}
      data-asked={asked || undefined}
      data-saving={busy || undefined}
      aria-busy={busy || undefined}
      style={asStyle({ ...columnSpan(from, to), "--at": lane })}
      onPointerDown={(e) => {
        if (!(e.target instanceof Element) || !e.target.closest(".cal-hit")) return;
        actions.grab(e.nativeEvent, e.currentTarget, task, movable);
      }}
      onContextMenu={(e) => {
        e.preventDefault();
        if (actions.isPressing()) return;
        const { clientX: x, clientY: y } = e;
        actions.ask(task, x || y ? { x, y } : e.currentTarget);
      }}
    >
      <Link
        to="/tasks/$taskId"
        params={{ taskId: task.id }}
        state={kit.cardState}
        draggable={false}
        className="cal-hit"
        title={labels.tooltip(task)}
        aria-label={labels.name(task)}
        tabIndex={tab}
        data-card={task.id}
        data-stop={key}
        data-at={[week, from, to, lane].join()}
        onFocus={() => actions.reach(key)}
        onDragStart={(e) => e.preventDefault()}
        onClick={(e) => {
          if (actions.takeSwallowedClick(e.detail)) e.preventDefault();
          else if (isPlainClick(e)) actions.open(task.id, key);
        }}
        onKeyDown={(e) => {
          if (!isMenuKey(e)) return actions.step(e);
          e.preventDefault();
          actions.ask(task, e.currentTarget);
        }}
      >
        <BarMarks task={task} today={today} own={own} weekly={weekly} />
        {sizable ? <span className="cal-grip" data-grip="" /> : null}
      </Link>
      <button
        type="button"
        className="cal-menu"
        aria-label={t`Actions for ${title}`}
        aria-haspopup="menu"
        aria-expanded={asked}
        tabIndex={tab}
        onClick={(e) => actions.ask(task, e.currentTarget)}
      >
        <EllipsisIcon aria-hidden="true" />
      </button>
      {finish ? (
        <button
          type="button"
          role="checkbox"
          aria-checked={false}
          aria-disabled={busy || undefined}
          className="cal-check"
          aria-label={`${finishLabel}: ${title}`}
          title={finishLabel}
          tabIndex={tab}
          onClick={() => {
            if (!busy) actions.finish(task, finish);
          }}
        >
          <span>
            <CheckIcon aria-hidden="true" />
          </span>
        </button>
      ) : null}
    </div>
  );
}
