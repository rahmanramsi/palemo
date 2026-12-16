import { useLingui } from "@lingui/react/macro";
import { EyeIcon, RotateCcwIcon, type LucideIcon } from "lucide-react";

import {
  reviewMarkKind,
  type ReviewMarkKind,
  type ReviewMarkTask,
} from "@/features/tasks/board/board-model";
import { cn } from "@/shared/lib/utils";

const icons: Record<ReviewMarkKind, LucideIcon> = {
  revision: RotateCcwIcon,
  requested: EyeIcon,
};

export function BoardReviewMark({ task }: { task: ReviewMarkTask }) {
  const { t } = useLingui();
  const kind = reviewMarkKind(task);
  if (!kind) return null;
  const label = kind === "revision" ? t`Revision requested` : t`Review requested`;
  const Icon = icons[kind];
  return (
    <span
      className={cn(
        "inline-flex min-w-0 items-center gap-1 text-xs",
        kind === "revision" ? "text-status-at-risk" : "text-muted-foreground",
      )}
      data-board-review-mark={kind}
    >
      <Icon aria-hidden="true" className="size-3.5 shrink-0" />
      <span className="truncate">{label}</span>
    </span>
  );
}
