import { msg } from "@lingui/core/macro";
import type { MessageDescriptor } from "@lingui/core";
import { useLingui } from "@lingui/react";
import { AlertTriangleIcon, CheckIcon, ClockIcon, MinusIcon, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

import type { Risk } from "@/api/generated/model/risk";
import type { RiskStatus } from "@/api/generated/model/riskStatus";
import { cn } from "@/shared/lib/utils";

export type StatusTone = "neutral" | "info" | "on_track" | "at_risk" | "late" | "danger";

const toneClass: Record<StatusTone, string> = {
  neutral: "bg-muted text-muted-foreground",
  info: "bg-info-bg text-info",
  on_track: "bg-status-on-track-bg text-status-on-track",
  at_risk: "bg-status-at-risk-bg text-status-at-risk",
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

export const riskLabels: Record<Risk, MessageDescriptor> = {
  on_track: msg`On track`,
  at_risk: msg`At risk`,
  late: msg`Late`,
};

export const riskStatusLabels: Record<RiskStatus, MessageDescriptor> = {
  ...riskLabels,
  not_measured: msg`Not measured yet`,
};

const riskIcons: Record<Risk, LucideIcon> = {
  on_track: CheckIcon,
  at_risk: AlertTriangleIcon,
  late: ClockIcon,
};

export function RiskBadge({
  risk,
  measured = true,
  className,
}: {
  risk: Risk;
  measured?: boolean;
  className?: string;
}) {
  const { i18n } = useLingui();
  if (!measured && risk !== "late") {
    return (
      <StatusBadge tone="neutral" icon={MinusIcon} {...(className ? { className } : {})}>
        {i18n._(msg`Not measured yet`)}
      </StatusBadge>
    );
  }
  return (
    <StatusBadge tone={risk} icon={riskIcons[risk]} {...(className ? { className } : {})}>
      {i18n._(riskLabels[risk])}
    </StatusBadge>
  );
}

export function RiskStatusBadge({ status, className }: { status: RiskStatus; className?: string }) {
  const known = status === "on_track" || status === "at_risk" || status === "late";
  return (
    <RiskBadge
      risk={known ? status : "on_track"}
      measured={known}
      {...(className ? { className } : {})}
    />
  );
}
