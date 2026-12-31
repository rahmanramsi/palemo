import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
import { EllipsisIcon } from "lucide-react";

import type { Task } from "@/api/generated/model/task";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  mayBeReviewerMove,
  planLaneMove,
  reviewerDecision,
  type BoardLane,
} from "@/features/tasks/board/board-model";
import { useTask } from "@/features/tasks/queries";
import { TaskStatusIcon, taskStatusLabels } from "@/shared/display/task-status";

function LaneOptions({
  task,
  lane,
  targets,
}: {
  task: Task;
  lane: BoardLane;
  targets: readonly BoardLane[];
}) {
  const { i18n } = useLinguiRuntime();
  const detail = useTask(task.status === "review" ? task.id : "").data;
  const rights = detail?.reviews.find((review) => review.status === "pending")?.permissions;
  const allowed = (target: BoardLane) => {
    if (target.key === lane.key || planLaneMove(task, lane, target).kind === "move") return true;
    if (!mayBeReviewerMove(task.status, target.status)) return false;
    return !detail || reviewerDecision(task.status, target.status, rights) !== null;
  };
  return targets.map((target) => (
    <DropdownMenuRadioItem
      key={target.key}
      value={target.key}
      closeOnClick
      disabled={!allowed(target)}
      data-board-move={target.key}
    >
      <TaskStatusIcon status={target.status} />
      <span className="min-w-0 truncate">
        {target.name ?? i18n._(taskStatusLabels[target.status])}
      </span>
    </DropdownMenuRadioItem>
  ));
}

export function CardMenu({
  task,
  lane,
  targets,
  disabled,
  onPick,
}: {
  task: Task;
  lane: BoardLane;
  targets: readonly BoardLane[];
  disabled: boolean;
  onPick: (to: BoardLane) => void;
}) {
  const { t } = useLingui();
  const name = task.title;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            type="button"
            variant="ghost"
            size="icon"
            disabled={disabled}
            className="absolute end-0.5 top-0.5 z-10 size-7.5 text-muted-foreground pointer-coarse:end-0 pointer-coarse:top-0 pointer-coarse:size-11"
            aria-label={t`Actions for ${name}`}
            data-board-card-menu=""
          />
        }
      >
        <EllipsisIcon aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-52">
        <DropdownMenuGroup>
          <DropdownMenuLabel>{t`Move to`}</DropdownMenuLabel>
          <DropdownMenuRadioGroup
            value={lane.key}
            onValueChange={(next: string) => {
              const to = targets.find((target) => target.key === next);
              if (to && to.key !== lane.key) onPick(to);
            }}
          >
            <LaneOptions task={task} lane={lane} targets={targets} />
          </DropdownMenuRadioGroup>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
