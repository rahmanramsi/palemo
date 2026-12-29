import type { ReactNode } from "react";

import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
import { useState } from "react";

import {
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from "@/components/ui/dropdown-menu";
import { snoozePresetLabels } from "@/features/collaboration/snooze/labels";
import { SnoozeDateDialog } from "@/features/collaboration/snooze/snooze-date-dialog";
import {
  currentTime,
  presetUntil,
  snoozePresets,
} from "@/features/collaboration/snooze/snooze-model";
import { useSnoozeActions } from "@/features/collaboration/snooze/use-snooze-actions";
import { useFormat } from "@/shared/lib/format";

export type SnoozeDialog = {
  pickDate: (taskId: string) => void;
  node: ReactNode;
};

export function useSnoozeDialog(): SnoozeDialog {
  const [taskId, setTaskId] = useState<string | null>(null);
  const [openedAt, setOpenedAt] = useState(0);
  const [open, setOpen] = useState(false);
  return {
    pickDate: (next) => {
      setTaskId(next);
      setOpenedAt(currentTime());
      setOpen(true);
    },
    node: (
      <SnoozeDateDialog
        taskId={taskId}
        openedAt={openedAt}
        open={open}
        onClose={() => setOpen(false)}
      />
    ),
  };
}

export function SnoozeMenuItems({
  taskId,
  onPickDate,
  onSnoozed,
}: {
  taskId: string;
  onPickDate: (taskId: string) => void;
  onSnoozed?: (() => void) | undefined;
}) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const format = useFormat();
  const actions = useSnoozeActions();
  const [now] = useState(currentTime);
  return (
    <>
      {snoozePresets.map((preset) => (
        <DropdownMenuItem
          key={preset}
          onClick={() => {
            actions.snooze(taskId, { preset });
            onSnoozed?.();
          }}
        >
          <span className="flex-1">{i18n._(snoozePresetLabels[preset])}</span>
          <span className="font-numeric text-xs text-muted-foreground tabular-nums">
            {format.dateTime(new Date(presetUntil(preset, now, format.timeZone)).toISOString())}
          </span>
        </DropdownMenuItem>
      ))}
      <DropdownMenuSeparator />
      <DropdownMenuItem onClick={() => onPickDate(taskId)}>{t`Pick date`}</DropdownMenuItem>
    </>
  );
}

export function SnoozeSubmenu({
  taskId,
  label,
  icon,
  onPickDate,
  onSnoozed,
}: {
  taskId: string;
  label: string;
  icon: ReactNode;
  onPickDate: (taskId: string) => void;
  onSnoozed?: (() => void) | undefined;
}) {
  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger>
        {icon}
        {label}
      </DropdownMenuSubTrigger>
      <DropdownMenuSubContent className="w-64">
        <SnoozeMenuItems taskId={taskId} onPickDate={onPickDate} onSnoozed={onSnoozed} />
      </DropdownMenuSubContent>
    </DropdownMenuSub>
  );
}
