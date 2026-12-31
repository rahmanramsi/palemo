import { useLingui } from "@lingui/react/macro";
import { Link } from "@tanstack/react-router";
import { ArrowUpRightIcon, CalendarDaysIcon, CheckIcon } from "lucide-react";
import { useRef, type RefObject } from "react";

import type { Task } from "@/api/generated/model/task";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { CalendarActions, CalendarKit } from "@/features/tasks/calendar/calendar-bar";
import { canMoveDates, finishActionOf } from "@/features/tasks/calendar/use-bar-changes";
import { taskFieldAccess } from "@/features/tasks/edit-model";
import { useLockText } from "@/features/tasks/inline/inline-trigger";
import { isPlainClick } from "@/shared/lib/plain-click";
import DateFieldPopup from "@/shared/pickers/date-field-popup";

export type AnchorBox = { left: number; top: number; width: number; height: number };
export type Asked = {
  taskId: string;
  kind: "menu" | "due";
  open: boolean;
  box: AnchorBox;
  back: RefObject<HTMLElement | null>;
};

export type BarMenuKit = Pick<CalendarKit, "viewerId" | "cardState"> & {
  actions: Pick<CalendarActions, "open" | "finish">;
};

export function BarMenu({
  asked,
  task,
  kit,
  busy,
  onClose,
  onDue,
  onPick,
}: {
  asked: Asked;
  task: Task;
  kit: BarMenuKit;
  busy: boolean;
  onClose: (kind: Asked["kind"]) => void;
  onDue: () => void;
  onPick: (due: string | null) => void;
}) {
  const { t } = useLingui();
  const anchorRef = useRef<HTMLSpanElement>(null);
  const { actions } = kit;
  const title = task.title;
  const movable = canMoveDates(task);
  const lockText = useLockText(taskFieldAccess(task).fieldsLock);
  const reason = movable ? null : (lockText ?? t`No permission`);
  const finish = finishActionOf(task, kit.viewerId);
  const menuOpen = asked.open && asked.kind === "menu";
  return (
    <>
      <span
        ref={anchorRef}
        aria-hidden="true"
        className="pointer-events-none fixed"
        style={asked.box}
      />
      <DropdownMenu open={menuOpen} onOpenChange={(next) => (next ? undefined : onClose("menu"))}>
        <DropdownMenuTrigger
          nativeButton={false}
          render={<span />}
          tabIndex={-1}
          aria-hidden="true"
          className="pointer-events-none fixed"
          style={asked.box}
        />
        <DropdownMenuContent
          aria-label={t`Actions for ${title}`}
          className="w-56"
          finalFocus={() => (asked.kind === "due" ? false : (asked.back.current ?? true))}
        >
          <DropdownMenuItem
            render={
              <Link
                to="/tasks/$taskId"
                params={{ taskId: task.id }}
                state={kit.cardState}
                onClick={(e) => {
                  if (isPlainClick(e)) actions.open(task.id, null);
                }}
              />
            }
          >
            <ArrowUpRightIcon aria-hidden="true" />
            {t`Open task`}
          </DropdownMenuItem>
          {finish ? (
            <DropdownMenuItem disabled={busy} onClick={() => actions.finish(task, finish)}>
              <CheckIcon aria-hidden="true" />
              {finish === "submit" ? t`Submit for review` : t`Mark done`}
            </DropdownMenuItem>
          ) : null}
          <DropdownMenuItem disabled={!movable || busy} onClick={onDue}>
            <CalendarDaysIcon aria-hidden="true" />
            <span className="grid min-w-0">
              {t`Change due date`}
              {reason ? <span className="text-xs">{reason}</span> : null}
            </span>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <DateFieldPopup
        open={asked.open && asked.kind === "due"}
        onOpenChange={(next) => (next ? undefined : onClose("due"))}
        title={t`Due date: ${title}`}
        value={task.due_date ?? ""}
        min={task.start_date ?? undefined}
        onSelect={(due) => onPick(due)}
        onClear={() => onPick(null)}
        anchorRef={anchorRef}
        triggerRef={asked.back}
      />
    </>
  );
}
