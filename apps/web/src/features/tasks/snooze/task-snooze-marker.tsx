import { useLingui } from "@lingui/react/macro";
import { AlarmClockIcon, RotateCcwIcon, XIcon } from "lucide-react";
import { useRef } from "react";

import type { TaskDetail } from "@/api/generated/model/taskDetail";
import { useActiveDivisionId } from "@/app/active-division";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  SnoozeSubmenu,
  useSnoozeActions,
  useSnoozeDialog,
  useTaskSnooze,
} from "@/features/collaboration/snooze";
import { useTaskDeleted } from "@/features/tasks/detail/task-gone";
import { markerUntil, readsTaskSnooze } from "@/features/tasks/snooze/snooze-marker-model";
import { PAGE_HEADING_ID } from "@/shared/components/page-heading-id";
import { DetailBanner } from "@/shared/detail/detail-banner";
import { useFormat } from "@/shared/lib/format";

export function TaskSnoozeMarker({ task }: { task: TaskDetail }) {
  const activeDivisionId = useActiveDivisionId();
  const query = useTaskSnooze(task.id, readsTaskSnooze(task.division_id, activeDivisionId));
  const until = markerUntil(query.data);
  if (useTaskDeleted() || !until) return null;
  return <SnoozeMarkerBanner taskId={task.id} until={until} />;
}

function SnoozeMarkerBanner({ taskId, until }: { taskId: string; until: string }) {
  const { t } = useLingui();
  const format = useFormat();
  const actions = useSnoozeActions();
  const dialog = useSnoozeDialog();
  const when = format.dateTime(until);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const focusTarget = useRef<HTMLElement | null>(null);
  const rememberTarget = () => {
    const dialog = triggerRef.current?.closest<HTMLElement>('[role="dialog"]');
    focusTarget.current = dialog ?? document.getElementById(PAGE_HEADING_ID);
  };
  const focusAfterEnd = () => requestAnimationFrame(() => focusTarget.current?.focus());
  return (
    <>
      <DetailBanner
        icon={AlarmClockIcon}
        action={
          <DropdownMenu>
            <DropdownMenuTrigger
              ref={triggerRef}
              render={<Button size="sm" variant="outline" className="pointer-coarse:h-11" />}
            >
              {t`Manage`}
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <SnoozeSubmenu
                taskId={taskId}
                label={t`Change snooze time`}
                icon={<AlarmClockIcon aria-hidden="true" />}
                onPickDate={dialog.pickDate}
              />
              <DropdownMenuItem
                onClick={() => {
                  rememberTarget();
                  actions.returnNow(taskId, focusAfterEnd);
                }}
              >
                <RotateCcwIcon aria-hidden="true" />
                {t`Return now`}
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={() => {
                  rememberTarget();
                  actions.cancel(taskId, focusAfterEnd);
                }}
              >
                <XIcon aria-hidden="true" />
                {t`Cancel snooze`}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        }
      >
        <span className="font-numeric tabular-nums">{t`Snoozed until ${when}`}</span>
      </DetailBanner>
      {dialog.node}
    </>
  );
}
