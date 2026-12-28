import { useLingui } from "@lingui/react/macro";

import type { TaskLabel } from "@/api/generated/model/taskLabel";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { labelToneClass, splitLabels } from "@/features/tasks/labels/label-model";
import { cn } from "@/shared/lib/utils";

export { labelToneClass } from "@/features/tasks/labels/label-model";

const chipClass =
  "inline-flex h-5 max-w-[16ch] min-w-0 shrink-0 items-center rounded-xl px-1.5 text-xs leading-none font-medium";

export function LabelChip({ label, className }: { label: TaskLabel; className?: string }) {
  return (
    <li className={cn(chipClass, labelToneClass(label.color), className)} title={label.name}>
      <span className="truncate">{label.name}</span>
    </li>
  );
}

export function LabelChips({
  labels,
  max,
  className,
}: {
  labels: readonly TaskLabel[];
  max?: number | undefined;
  className?: string | undefined;
}) {
  const { t } = useLingui();
  if (labels.length === 0) return null;
  const { shown, hidden } = splitLabels(labels, max);
  const more = hidden.length;
  const allNames = labels.map((l) => l.name).join(", ");
  const hiddenNames = hidden.map((l) => l.name).join(", ");
  return (
    <ul
      aria-label={t`Labels`}
      className={cn("flex min-w-0 flex-wrap items-center gap-1", className)}
    >
      {shown.map((label) => (
        <LabelChip key={label.id} label={label} />
      ))}
      {more > 0 ? (
        <li className="contents">
          <Tooltip>
            <TooltipTrigger
              render={
                <span
                  className={cn(chipClass, labelToneClass("gray"), "font-numeric tabular-nums")}
                />
              }
            >
              <span aria-hidden="true">{`+${more}`}</span>
              <span className="sr-only">{hiddenNames}</span>
            </TooltipTrigger>
            <TooltipContent className="flex-wrap">{allNames}</TooltipContent>
          </Tooltip>
        </li>
      ) : null}
    </ul>
  );
}
