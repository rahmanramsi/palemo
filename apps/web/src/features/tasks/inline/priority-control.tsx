import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
import { useState } from "react";

import type { TaskDetail } from "@/api/generated/model/taskDetail";
import type { TaskPriority } from "@/api/generated/model/taskPriority";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { usePickerStart } from "@/features/tasks/detail/picker-start";
import { taskFieldAccess } from "@/features/tasks/edit-model";
import { InlineTrigger, LockedValue } from "@/features/tasks/inline/inline-trigger";
import { useDirectSave, useFieldSaving } from "@/features/tasks/inline/use-direct-save";
import { TaskPriorityIcon } from "@/shared/display/task-priority-icon";
import { taskPriorityLabels, taskPriorityOptions } from "@/shared/display/task-priority";

export function PriorityControl({ task }: { task: TaskDetail }) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const access = taskFieldAccess(task);
  const saving = useFieldSaving(task.id, ["priority"]);
  const save = useDirectSave(task.id);
  const start = usePickerStart();
  const [open, setOpen] = useState(start !== null);
  const [opened, setOpened] = useState(task);
  const current = i18n._(taskPriorityLabels[task.priority]);
  if (!access.fields) return <LockedValue reason={access.fieldsLock}>{current}</LockedValue>;
  return (
    <DropdownMenu
      open={open}
      onOpenChange={(next) => {
        if (next && saving !== "idle") return;
        if (next) setOpened(task);
        setOpen(next);
        if (!next) start?.onClosed();
      }}
    >
      <DropdownMenuTrigger
        render={
          <InlineTrigger
            label={t`Priority: ${current}`}
            saving={saving}
            inFacts
            className="-ms-1"
            data-task-priority-control=""
          >
            <span className="flex min-w-0 items-center gap-1.5">
              <TaskPriorityIcon priority={task.priority} />
              {current}
            </span>
          </InlineTrigger>
        }
      />
      <DropdownMenuContent align="start" className="w-44">
        <DropdownMenuGroup>
          <DropdownMenuLabel>{t`Priority`}</DropdownMenuLabel>
          <DropdownMenuRadioGroup
            value={opened.priority}
            onValueChange={(next: TaskPriority) => {
              if (next !== opened.priority) void save(opened, { priority: next });
            }}
          >
            {taskPriorityOptions.map((priority) => (
              <DropdownMenuRadioItem key={priority} value={priority} closeOnClick>
                <TaskPriorityIcon priority={priority} />
                {i18n._(taskPriorityLabels[priority])}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
