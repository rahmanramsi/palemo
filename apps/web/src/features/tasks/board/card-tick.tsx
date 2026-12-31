import { useLingui } from "@lingui/react/macro";
import { CircleCheckIcon } from "lucide-react";

import type { Task } from "@/api/generated/model/task";
import { Button } from "@/components/ui/button";
import type { FinishAction } from "@/features/tasks/calendar/use-bar-changes";
import { cn } from "@/shared/lib/utils";

export const cardTitleCellClass = "col-start-1 row-start-2";
export const tickedTitleClass = "indent-6 pointer-coarse:indent-8";

export function TickMark() {
  return (
    <span
      aria-hidden="true"
      className={cn(cardTitleCellClass, "flex h-5 w-4 items-center text-muted-foreground")}
    >
      <CircleCheckIcon className="size-4" />
    </span>
  );
}

export function CardTick({
  task,
  action,
  busy,
  onFinish,
}: {
  task: Task;
  action: FinishAction;
  busy: boolean;
  onFinish: () => void;
}) {
  const { t } = useLingui();
  const title = task.title;
  const label = action === "submit" ? t`Submit for review` : t`Mark done`;
  return (
    <Button
      type="button"
      role="checkbox"
      variant="ghost"
      size="icon"
      aria-checked={false}
      aria-disabled={busy || undefined}
      aria-label={`${label}: ${title}`}
      title={label}
      onClick={() => {
        if (!busy) onFinish();
      }}
      className={cn(
        cardTitleCellClass,
        "z-10 -ms-1 -mt-0.5 -mb-0.5 size-6 self-start text-muted-foreground pointer-coarse:-ms-3.5 pointer-coarse:-mt-6.5 pointer-coarse:mb-0.5 pointer-coarse:size-11 pointer-coarse:items-end pointer-coarse:pb-0 pointer-fine:hover:text-primary active:text-primary",
      )}
      data-board-card-tick=""
    >
      <CircleCheckIcon aria-hidden="true" />
    </Button>
  );
}
