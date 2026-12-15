import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
import { BotIcon, ClockIcon, EyeIcon } from "lucide-react";
import type { ReactNode } from "react";

import type { Kpi } from "@/api/generated/model/kpi";
import {
  actualSourceV2Labels,
  directionLabels,
  monitoringLabel,
} from "@/features/objectives/labels";
import { KpiTrendIndicator } from "@/features/objectives/components/kpi-trend";
import { usePeriodText } from "@/features/objectives/kpi-list-queries";
import { KpiLink } from "@/shared/display/kpi-link";
import { ProgressBar } from "@/shared/display/progress-bar";
import { RiskStatusBadge, riskStatusLabels, StatusBadge } from "@/shared/display/status-badge";
import { useFormat } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";
import { PicAvatars } from "@/shared/display/pic-avatars";

const INLINE_UNIT_MAX = 8;

export function KpiValue({ kpi, value }: { kpi: Kpi; value: number | null }) {
  const format = useFormat();
  if (value === null) return <span className="text-muted-foreground">–</span>;
  const unit = kpi.unit;
  if (unit?.trim() === "%") {
    const exact = `${format.number(value)}%`;
    const rounded = format.percent(value);
    return (
      <span
        className="font-numeric whitespace-nowrap tabular-nums"
        {...(exact !== rounded ? { title: exact } : {})}
      >
        {rounded}
      </span>
    );
  }
  if (!unit || unit.length <= INLINE_UNIT_MAX) {
    return (
      <span className="font-numeric whitespace-nowrap tabular-nums">
        {format.number(value)}
        {unit ? <span className="text-muted-foreground"> {unit}</span> : null}
      </span>
    );
  }
  return (
    <span className="inline-grid max-w-full min-w-0 justify-items-end font-numeric tabular-nums">
      <span className="whitespace-nowrap">{format.number(value)}</span>
      <span title={unit} className="max-w-full truncate text-xs text-muted-foreground sm:max-w-32">
        {unit}
      </span>
    </span>
  );
}

export function KpiActual({
  kpi,
  align = "end",
  withLastCheckin = false,
}: {
  kpi: Kpi;
  align?: "start" | "end";
  withLastCheckin?: boolean;
}) {
  const { i18n } = useLinguiRuntime();
  const { t } = useLingui();
  const source = kpi.actual_source_v2;
  const automatic = source === "tasks_done" || source === "tasks_done_percent";
  return (
    <span
      className={cn("grid gap-0.5", align === "end" ? "justify-items-end" : "justify-items-start")}
    >
      <KpiValue kpi={kpi} value={kpi.actual} />
      <span
        className={cn(
          "inline-flex items-start gap-1 text-xs text-muted-foreground",
          align === "end" && "text-end",
        )}
      >
        {automatic ? <BotIcon aria-hidden="true" className="mt-px size-3.5 shrink-0" /> : null}
        {i18n._(actualSourceV2Labels[source])}
      </span>
      {withLastCheckin && source === "checkins" ? (
        <span
          className={cn(
            "flex flex-wrap items-center gap-x-1.5 text-xs text-muted-foreground",
            align === "end" && "justify-end text-end",
          )}
        >
          {t`Last actual`}
          <KpiLastCheckinTrend kpi={kpi} empty={t`None`} className="text-foreground" />
        </span>
      ) : null}
      <KpiCheckinState kpi={kpi} />
    </span>
  );
}

export function KpiCheckinState({ kpi, className }: { kpi: Kpi; className?: string }) {
  const { t } = useLingui();
  if (kpi.checkin_overdue)
    return (
      <StatusBadge tone="late" icon={ClockIcon} {...(className ? { className } : {})}>
        {t`Actual overdue`}
      </StatusBadge>
    );
  if (kpi.needs_checkin)
    return (
      <StatusBadge tone="at_risk" icon={ClockIcon} {...(className ? { className } : {})}>
        {t`Actual due`}
      </StatusBadge>
    );
  return null;
}

export function MonitoringBadge({ className }: { className?: string }) {
  const { i18n } = useLinguiRuntime();
  return (
    <StatusBadge tone="neutral" icon={EyeIcon} {...(className ? { className } : {})}>
      {i18n._(monitoringLabel)}
    </StatusBadge>
  );
}

export function KpiAchievement({ kpi }: { kpi: Kpi }) {
  const { t } = useLingui();
  const name = kpi.name;
  return (
    <ProgressBar value={kpi.achievement} label={t`Achievement of ${name}`} className="min-w-28" />
  );
}

export function KpiScore({ kpi }: { kpi: Kpi }) {
  const { t } = useLingui();
  if (kpi.monitoring) return <span className="text-sm text-muted-foreground">{t`Not scored`}</span>;
  return <KpiAchievement kpi={kpi} />;
}

export function KpiRisk({ kpi, className }: { kpi: Kpi; className?: string }) {
  if (kpi.monitoring) return <MonitoringBadge {...(className ? { className } : {})} />;
  return <RiskStatusBadge status={kpi.risk_status} />;
}

export function KpiRiskMark({ kpi }: { kpi: Kpi }) {
  const { i18n } = useLinguiRuntime();
  if (kpi.monitoring)
    return <span className="text-sm text-muted-foreground">{i18n._(monitoringLabel)}</span>;
  if (kpi.risk_status === "late" || kpi.risk_status === "at_risk")
    return <RiskStatusBadge status={kpi.risk_status} />;
  return (
    <span className="text-sm text-muted-foreground">
      {i18n._(riskStatusLabels[kpi.risk_status])}
    </span>
  );
}

export function KpiActualCompact({ kpi }: { kpi: Kpi }) {
  return (
    <span className="grid justify-items-end gap-1">
      <KpiValue kpi={kpi} value={kpi.actual} />
      <KpiCheckinState kpi={kpi} />
    </span>
  );
}

export function KpiName({
  kpi,
  withMeta = false,
  plain = false,
  weightSlot,
  link = true,
}: {
  kpi: Kpi;
  withMeta?: boolean;
  plain?: boolean;
  weightSlot?: ReactNode;
  link?: boolean;
}) {
  const { i18n } = useLinguiRuntime();
  const { t } = useLingui();
  const format = useFormat();
  const weight = format.percent(kpi.weight);
  return (
    <span className="grid min-w-0 gap-0.5">
      {link ? (
        <KpiLink kpiId={kpi.id} className="font-medium">
          {kpi.name}
        </KpiLink>
      ) : (
        <span className="font-medium [overflow-wrap:anywhere]">{kpi.name}</span>
      )}
      {plain ? null : (
        <span className="flex flex-wrap gap-x-3 gap-y-0.5 text-xs font-normal text-muted-foreground">
          <span>{i18n._(directionLabels[kpi.direction])}</span>
          {withMeta ? (
            <>
              {kpi.monitoring
                ? null
                : (weightSlot ?? (
                    <span className="whitespace-nowrap">
                      {t`Weight`}{" "}
                      <span className="font-numeric text-foreground tabular-nums">{weight}</span>
                    </span>
                  ))}
              <span className="min-w-0 [overflow-wrap:anywhere]">
                {t`Person in charge`}{" "}
                {kpi.pics.length > 0 ? (
                  <PicAvatars people={kpi.pics} withName className="text-foreground" />
                ) : (
                  t`None`
                )}
              </span>
            </>
          ) : null}
        </span>
      )}
    </span>
  );
}

export function KpiTarget({ kpi }: { kpi: Kpi }) {
  const { t } = useLingui();
  const format = useFormat();
  const baselineValue = kpi.baseline_value;
  const baseline = baselineValue === null ? null : format.number(baselineValue);
  return (
    <span className="grid justify-items-end gap-0.5">
      {kpi.target_value === null ? (
        <span className="text-muted-foreground">{t`None`}</span>
      ) : (
        <KpiValue kpi={kpi} value={kpi.target_value} />
      )}
      {baseline !== null ? (
        <span className="font-numeric text-xs whitespace-nowrap tabular-nums text-muted-foreground">
          {t`From ${baseline}`}
        </span>
      ) : null}
    </span>
  );
}

export function KpiTargetValue({ kpi }: { kpi: Kpi }) {
  const { t } = useLingui();
  return kpi.target_value === null ? (
    <span className="text-muted-foreground">{t`None`}</span>
  ) : (
    <KpiValue kpi={kpi} value={kpi.target_value} />
  );
}

export function KpiBaselineValue({ kpi }: { kpi: Kpi }) {
  const { t } = useLingui();
  return kpi.baseline_value === null ? (
    <span className="text-muted-foreground">{t`None`}</span>
  ) : (
    <KpiValue kpi={kpi} value={kpi.baseline_value} />
  );
}

export function KpiPic({ kpi }: { kpi: Kpi }) {
  const { t } = useLingui();
  return kpi.pics.length > 0 ? (
    <PicAvatars people={kpi.pics} withName />
  ) : (
    <span className="text-muted-foreground">{t`None`}</span>
  );
}

export function KpiWeight({ kpi }: { kpi: Kpi }) {
  const format = useFormat();
  return <span className="font-numeric tabular-nums">{format.percent(kpi.weight)}</span>;
}

export function KpiLastCheckin({
  kpi,
  empty,
  className,
}: {
  kpi: Kpi;
  empty: string;
  className?: string;
}) {
  const { t } = useLingui();
  const format = useFormat();
  const periodText = usePeriodText();
  const period = kpi.last_checkin_period;
  if (!period) return <span className={cn("text-muted-foreground", className)}>{empty}</span>;
  const entered = kpi.last_checkin_at ? format.timestampDate(kpi.last_checkin_at) : null;
  return (
    <span
      className={cn("font-numeric whitespace-nowrap tabular-nums", className)}
      {...(entered ? { title: t`Entered ${entered}` } : {})}
    >
      {periodText(period.label, true)}
    </span>
  );
}

export function KpiLastCheckinTrend({
  kpi,
  empty,
  showEntered = false,
  className,
}: {
  kpi: Kpi;
  empty: string;
  showEntered?: boolean;
  className?: string;
}) {
  const { t } = useLingui();
  const format = useFormat();
  const entered =
    showEntered && kpi.last_checkin_period && kpi.last_checkin_at
      ? format.timestampDate(kpi.last_checkin_at)
      : null;
  const line = (
    <span className={cn("inline-flex flex-wrap items-center gap-x-2 gap-y-0.5", className)}>
      <KpiLastCheckin kpi={kpi} empty={empty} />
      <KpiTrendIndicator kpi={kpi} />
    </span>
  );
  if (!entered) return line;
  return (
    <span className="grid gap-0.5">
      {line}
      <span className="text-xs text-muted-foreground">{t`Entered ${entered}`}</span>
    </span>
  );
}

export function KpiCard({
  kpi,
  actions,
  weightSlot,
  checkinAction,
  showRisk = true,
}: {
  kpi: Kpi;
  actions?: ReactNode;
  weightSlot?: ReactNode;
  checkinAction?: ReactNode;
  showRisk?: boolean;
}) {
  const { t } = useLingui();
  const checkins = kpi.actual_source_v2 === "checkins";
  const risk = showRisk ? <KpiRiskMark kpi={kpi} /> : null;
  return (
    <div className="grid grid-cols-1 gap-3 rounded-xl border bg-card p-3">
      <div className="flex items-start justify-between gap-2">
        <KpiName kpi={kpi} plain />
        {actions}
      </div>
      <KpiScore kpi={kpi} />
      <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
        <dt className="text-muted-foreground">{checkins ? t`Actual to date` : t`Actual`}</dt>
        <dd className="min-w-0 text-right">
          <KpiActualCompact kpi={kpi} />
        </dd>
        <dt className="text-muted-foreground">{t`Target`}</dt>
        <dd className="min-w-0 text-right">
          <KpiTargetValue kpi={kpi} />
        </dd>
        {weightSlot ? (
          <>
            <dt className="self-center text-muted-foreground">{t`Weight`}</dt>
            <dd className="flex min-w-0 justify-end text-right">{weightSlot}</dd>
          </>
        ) : null}
      </dl>
      {risk || checkinAction ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          {risk}
          {checkinAction}
        </div>
      ) : null}
    </div>
  );
}
