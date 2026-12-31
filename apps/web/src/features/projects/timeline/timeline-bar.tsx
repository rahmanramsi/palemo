import { useLingui } from "@lingui/react/macro";
import { Link } from "@tanstack/react-router";
import { EllipsisIcon } from "lucide-react";
import type { KeyboardEvent } from "react";

import type { Task } from "@/api/generated/model/task";
import type { TimelineLabels } from "@/features/projects/timeline/timeline-labels";
import type { TimelineRow } from "@/features/projects/timeline/timeline-rows";
import { BarCheck } from "@/features/tasks/calendar/bar-check";
import type { BarMenuKit } from "@/features/tasks/calendar/bar-menu";
import { isMenuKey, type MenuPlace } from "@/features/tasks/calendar/calendar-bar";
import { toneOf } from "@/features/tasks/calendar/calendar-labels";
import { BarPics, BarStatusIcon } from "@/features/tasks/calendar/calendar-marks";
import {
  canMoveDates,
  finishActionOf,
  type FinishAction,
} from "@/features/tasks/calendar/use-bar-changes";
import { isClosedStatus } from "@/features/tasks/labels";
import { isPlainClick } from "@/shared/lib/plain-click";

const TITLE_ROOM = 112;
const CONTROLS_ROOM = 150;
const LEAST_LABEL = 48;
const CHECK_ROOM = 28;
const MENU_GAP = 4;

export type TimelineActions = BarMenuKit["actions"] & {
  grab: (event: PointerEvent, row: TimelineRow, movable: boolean) => void;
  carry: (event: PointerEvent, task: Task, movable: boolean) => void;
  takeSwallowedClick: (clicks: number) => boolean;
  isPressing: () => boolean;
  ask: (task: Task, key: string, place: MenuPlace, kind?: "menu" | "due") => void;
  finishRow: (row: TimelineRow, action: FinishAction) => void;
  step: (event: KeyboardEvent<HTMLElement>, row: TimelineRow) => void;
  reach: (key: string) => void;
};

export type TimelineKit = Omit<BarMenuKit, "actions"> & {
  actions: TimelineActions;
  labels: TimelineLabels;
  today: string;
  byPic: boolean;
};

export function TimelineBar({
  row,
  top,
  left,
  width,
  hidden,
  kit,
  current,
  busy,
  lifted,
  asked,
}: {
  row: TimelineRow;
  top: number;
  left: number;
  width: number;
  hidden: number;
  kit: TimelineKit;
  current: boolean;
  busy: boolean;
  lifted: boolean;
  asked: boolean;
}) {
  const { t } = useLingui();
  const { task, key } = row;
  const { actions, labels, today } = kit;
  const title = task.title;
  const movable = canMoveDates(task) && !busy;
  const inside = width >= TITLE_ROOM;
  const finish = width >= CONTROLS_ROOM ? finishActionOf(task, kit.viewerId) : null;
  const labelRoom = Math.max(LEAST_LABEL, width - hidden - (finish ? CHECK_ROOM : 0));
  const tab = current ? 0 : -1;
  const icon = <BarStatusIcon task={task} today={today} />;
  const pics = kit.byPic ? null : <BarPics task={task} />;
  return (
    <div
      className="tl-bar"
      role="listitem"
      data-bar={key}
      data-task={task.id}
      data-tone={toneOf(task, today)}
      data-closed={isClosedStatus(task.status) || undefined}
      data-lifted={lifted || undefined}
      data-asked={asked || undefined}
      data-saving={busy || undefined}
      aria-busy={busy || undefined}
      style={{ top, left }}
      onContextMenu={(e) => {
        e.preventDefault();
        if (actions.isPressing()) return;
        const { clientX: x, clientY: y } = e;
        actions.ask(task, key, x || y ? { x, y } : e.currentTarget);
      }}
    >
      <Link
        to="/tasks/$taskId"
        params={{ taskId: task.id }}
        state={kit.cardState}
        draggable={false}
        className="tl-hit"
        title={labels.task.tooltip(task)}
        aria-label={labels.task.name(task)}
        tabIndex={tab}
        data-card={task.id}
        data-stop={key}
        onFocus={() => actions.reach(key)}
        onDragStart={(e) => e.preventDefault()}
        onPointerDown={(e) => actions.grab(e.nativeEvent, row, movable)}
        onClick={(e) => {
          if (actions.takeSwallowedClick(e.detail)) e.preventDefault();
          else if (isPlainClick(e)) actions.open(task.id, key);
        }}
        onKeyDown={(e) => {
          if (!isMenuKey(e)) return actions.step(e, row);
          e.preventDefault();
          actions.ask(task, key, e.currentTarget);
        }}
      >
        <span
          className="tl-fill"
          data-fill=""
          style={{ width, paddingRight: finish ? CHECK_ROOM : 0 }}
        >
          {inside ? (
            <span className="tl-label" style={{ maxWidth: Math.min(labelRoom, width) }}>
              {icon}
              <span className="tl-title">{title}</span>
              {width >= CONTROLS_ROOM && labelRoom >= TITLE_ROOM ? pics : null}
            </span>
          ) : null}
          {movable ? (
            <>
              <span className="tl-grip" data-grip="start" />
              <span className="tl-grip" data-grip="end" />
            </>
          ) : null}
        </span>
        {inside ? null : (
          <span className="tl-out">
            {icon}
            <span className="tl-title">{title}</span>
            {pics}
          </span>
        )}
      </Link>
      {finish ? (
        <BarCheck
          title={title}
          action={finish}
          busy={busy}
          tabIndex={tab}
          style={{ left: width - CHECK_ROOM }}
          onFinish={() => actions.finishRow(row, finish)}
        />
      ) : null}
      <button
        type="button"
        className="tl-menu"
        data-after={inside ? undefined : ""}
        style={inside ? { left: width + MENU_GAP } : undefined}
        aria-label={t`Actions for ${title}`}
        aria-haspopup="menu"
        aria-expanded={asked}
        tabIndex={tab}
        onClick={(e) => actions.ask(task, key, e.currentTarget)}
      >
        <EllipsisIcon aria-hidden="true" />
      </button>
    </div>
  );
}
