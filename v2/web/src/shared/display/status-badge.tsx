import { useLingui } from "@lingui/react/macro";
import { ClockIcon, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "@/shared/lib/utils";

export type StatusTone = "neutral" | "info" | "success" | "warning" | "late" | "danger";

const toneClass: Record<StatusTone, string> = {
  neutral: "bg-muted text-muted-foreground",
  info: "bg-info-bg text-info",
  success: "bg-status-success-bg text-status-success",
  warning: "bg-status-warning-bg text-status-warning",
  late: "bg-status-late-bg text-status-late",
  danger: "bg-destructive/10 text-destructive dark:bg-destructive/20",
};

export function statusToneClass(tone: StatusTone): string {
  return toneClass[tone];
}

export function StatusBadge({
  tone = "neutral",
  icon: Icon,
  children,
  className,
}: {
  tone?: StatusTone;
  icon?: LucideIcon | undefined;
  children: ReactNode;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex min-h-6 w-fit shrink-0 items-center gap-1 rounded-xl px-2 py-0.5 text-xs leading-tight font-medium",
        toneClass[tone],
        className,
      )}
    >
      {Icon ? <Icon aria-hidden="true" className="size-3.5 shrink-0" /> : null}
      {children}
    </span>
  );
}

export const nameWithBadgeClass = "flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1";

export function LateBadge() {
  const { t } = useLingui();
  return (
    <StatusBadge tone="late" icon={ClockIcon}>
      {t`Late`}
    </StatusBadge>
  );
}
