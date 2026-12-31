import { useLingui } from "@lingui/react/macro";
import { CircleHelpIcon } from "lucide-react";
import type { ReactNode } from "react";

import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/shared/lib/utils";

export const helpTriggerClass =
  "relative inline-flex size-6 shrink-0 items-center justify-center rounded-full align-middle text-muted-foreground hover:text-foreground after:absolute after:-inset-3 after:content-[''] pointer-fine:after:-inset-1";

export function HelpPopover({
  label,
  triggerLabel,
  children,
  className,
}: {
  label: string;
  triggerLabel?: string;
  children: ReactNode;
  className?: string;
}) {
  const { t } = useLingui();
  return (
    <Popover>
      <PopoverTrigger
        aria-label={triggerLabel ?? t`About ${label}`}
        className={cn(helpTriggerClass, className)}
      >
        <CircleHelpIcon aria-hidden="true" className="size-4" />
      </PopoverTrigger>
      <PopoverContent side="top" className="w-auto max-w-72">
        <PopoverTitle>{label}</PopoverTitle>
        <div className="text-sm text-pretty text-muted-foreground">{children}</div>
      </PopoverContent>
    </Popover>
  );
}

export function LabelValue({
  label,
  value,
  className,
}: {
  label: ReactNode;
  value: ReactNode;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex h-6 items-center gap-1 rounded-full bg-muted px-2 text-xs whitespace-nowrap text-muted-foreground",
        className,
      )}
    >
      {label}
      <span className="font-numeric font-medium text-foreground tabular-nums">{value}</span>
    </span>
  );
}
