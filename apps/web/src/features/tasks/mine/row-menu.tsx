import { useLingui } from "@lingui/react/macro";
import { ArrowDownIcon, ArrowUpIcon, EllipsisIcon } from "lucide-react";

import type { MyTaskGroupName } from "@/api/generated/model/myTaskGroupName";
import type { Task } from "@/api/generated/model/task";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useMineGroupLabels } from "@/features/tasks/mine/labels";
import { mineGroups } from "@/features/tasks/mine/mine-model";
import type { MineActions } from "@/features/tasks/mine/mine-actions";

export function RowMenu({
  task,
  group,
  open,
  actions,
}: {
  task: Task;
  group: MyTaskGroupName;
  open: boolean;
  actions: MineActions;
}) {
  const { t } = useLingui();
  const labels = useMineGroupLabels();
  const title = task.title;
  return (
    <DropdownMenu open={open} onOpenChange={(next) => actions.menu(next ? task.id : null)}>
      <DropdownMenuTrigger
        render={
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className="absolute end-2 top-1/2 z-10 -translate-y-1/2 text-muted-foreground pointer-coarse:end-0 pointer-coarse:size-11 pointer-fine:opacity-0 pointer-fine:group-hover/row:opacity-100 pointer-fine:focus-visible:opacity-100 pointer-fine:aria-expanded:opacity-100"
            aria-label={t`Actions for ${title}`}
            data-mine-menu=""
          />
        }
      >
        <EllipsisIcon aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        className="w-52"
        finalFocus={() => actions.rowLink(task.id) ?? true}
      >
        <DropdownMenuGroup>
          <DropdownMenuLabel>
            {t({ message: "Group", context: "personal task group" })}
          </DropdownMenuLabel>
          <DropdownMenuRadioGroup
            value={group}
            onValueChange={(next: MyTaskGroupName) => {
              if (next !== group) actions.moveTo(task, next);
            }}
          >
            {mineGroups.map((id) => (
              <DropdownMenuRadioItem key={id} value={id} closeOnClick data-mine-move={id}>
                {labels[id]}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => actions.step(task, -1)}>
          <ArrowUpIcon aria-hidden="true" />
          {t`Move up`}
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => actions.step(task, 1)}>
          <ArrowDownIcon aria-hidden="true" />
          {t`Move down`}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
