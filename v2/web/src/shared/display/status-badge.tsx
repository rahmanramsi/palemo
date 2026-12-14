// Text badges for statuses (UX §7.6: text + icon, never color alone). Screens map their enum to a
// `tone` and a translated label; risk (`on_track` / `at_risk` / `late`) has a ready-made badge.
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
        // One line (h-6) where there is room; in a cell narrower than the label it wraps inside
        // the badge instead of running into the next column (F-r8-017). `shrink-0` keeps flex rows
        // on one line.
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

/** Label of a `RiskStatus` filter option or count, incl. "Not measured yet" (F-r7-058). */
export const riskStatusLabels: Record<RiskStatus, MessageDescriptor> = {
  ...riskLabels,
  not_measured: msg`Not measured yet`,
};

const riskIcons: Record<Risk, LucideIcon> = {
  on_track: CheckIcon,
  at_risk: AlertTriangleIcon,
  late: ClockIcon,
};

/**
 * Risk badge (✓ / ! / ⏱ + text) with the status tokens of UX §3.4. `measured={false}` (nothing
 * measured yet, e.g. achievement null) shows the neutral "Not measured yet" label (the one wording for this state, F-r7-058) instead of a computed
 * "At risk" (W-35); "Late" stays, because the period has ended.
 */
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

/**
 * Risk of an objective or KPI from the API's `risk_status`: `not_measured` (and unknown future
 * values, which the contract says to treat as neutral) shows the neutral "Not measured yet".
 */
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
