import { msg } from "@lingui/core/macro";
import type { MessageDescriptor } from "@lingui/core";
import { useLingui } from "@lingui/react";
import { ChevronDownIcon, Loader2Icon } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { FieldSaving, TaskLockReason } from "@/features/tasks/edit-model";
import { taskStatusLabels } from "@/shared/display/task-status";
import { cn } from "@/shared/lib/utils";

const lockLabels: Record<TaskLockReason, MessageDescriptor> = {
  review: taskStatusLabels.review,
  done: taskStatusLabels.done,
  rejected: taskStatusLabels.rejected,
  project_closed: msg`Project closed`,
  subtask: msg`A sub-task always has the KPI and project of its parent.`,
  year_closed: msg`This year is closed. Its objectives and KPIs can only be changed by an admin.`,
};

export function InlineTrigger({
  label,
  prefix,
  saving,
  inFacts = false,
  className,
  children,
  ...props
}: Omit<ComponentProps<typeof Button>, "variant" | "size" | "type" | "aria-label" | "prefix"> & {
  label?: string;
  prefix?: string;
  saving: FieldSaving;
  inFacts?: boolean;
}) {
  return (
    <Button
      {...props}
      type="button"
      variant="ghost"
      size="sm"
      aria-label={label}
      aria-busy={saving === "saving" || undefined}
      aria-disabled={saving !== "idle" || undefined}
      className={cn(
        "h-auto max-w-full min-w-0 shrink justify-start gap-1 px-1 text-start text-sm font-normal whitespace-normal",
        inFacts
          ? "-my-1.5 py-1.5 pointer-coarse:-my-3 pointer-coarse:py-3"
          : "min-h-8 pointer-coarse:min-h-11",
        saving === "blocked" && "opacity-60 transition-opacity delay-150",
        className,
      )}
    >
      <span className="min-w-0 [overflow-wrap:anywhere]">
        {prefix ? <span className="sr-only">{`${prefix}: `}</span> : null}
        {children}
      </span>
      {saving === "saving" ? (
        <Loader2Icon
          aria-hidden="true"
          className="size-4 shrink-0 animate-spin text-muted-foreground motion-reduce:animate-none"
        />
      ) : (
        <ChevronDownIcon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
      )}
    </Button>
  );
}

export function useLockText(reason: TaskLockReason | null): string | null {
  const { i18n } = useLingui();
  return reason ? i18n._(lockLabels[reason]) : null;
}

export function LockedValue({
  reason,
  details,
  block = false,
  className,
  children,
}: {
  reason: TaskLockReason | null;
  details?: ReactNode;
  block?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const text = useLockText(reason);
  if (!text) return children;
  return (
    <Tooltip>
      <TooltipTrigger
        render={block ? <div /> : <span />}
        className={cn("max-w-full min-w-0", !block && "inline-flex items-center", className)}
        data-task-locked={reason ?? undefined}
      >
        {children}
      </TooltipTrigger>
      <TooltipContent
        align={block ? "start" : "center"}
        className="grid gap-0.5 text-start [overflow-wrap:anywhere]"
      >
        {details}
        <span>{text}</span>
      </TooltipContent>
    </Tooltip>
  );
}
