import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
import { BotIcon, ClockIcon } from "lucide-react";
import type { ReactNode } from "react";

import type { Kpi } from "@/api/generated/model/kpi";
import { directionLabels } from "@/features/objectives/labels";
import { KpiTrendIndicator } from "@/features/objectives/components/kpi-trend";
import { usePeriodText } from "@/features/objectives/kpi-list-queries";
import { KpiLink } from "@/shared/display/kpi-link";
import { ProgressBar } from "@/shared/display/progress-bar";
import { LateBadge, nameWithBadgeClass, StatusBadge } from "@/shared/display/status-badge";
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
      <StatusBadge tone="warning" icon={ClockIcon} {...(className ? { className } : {})}>
        {t`Actual due`}
      </StatusBadge>
    );
  return null;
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
  if (kpi.monitoring) return <span className="sr-only">{t`Not scored`}</span>;
  return <KpiAchievement kpi={kpi} />;
}

export function isKpiLate(kpi: Pick<Kpi, "monitoring" | "risk_status">): boolean {
  return !kpi.monitoring && kpi.risk_status === "late";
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
      <span className={nameWithBadgeClass}>
        {link ? (
          <KpiLink kpiId={kpi.id} className="font-medium">
            {kpi.name}
          </KpiLink>
        ) : (
          <span className="font-medium [overflow-wrap:anywhere]">{kpi.name}</span>
        )}
        {isKpiLate(kpi) ? <LateBadge /> : null}
      </span>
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
  className,
}: {
  kpi: Kpi;
  empty: string;
  className?: string;
}) {
  return (
    <span className={cn("inline-flex flex-wrap items-center gap-x-2 gap-y-0.5", className)}>
      <KpiLastCheckin kpi={kpi} empty={empty} />
      <KpiTrendIndicator kpi={kpi} />
    </span>
  );
}

export function KpiCard({
  kpi,
  actions,
  weightSlot,
  checkinAction,
}: {
  kpi: Kpi;
  actions?: ReactNode;
  weightSlot?: ReactNode;
  checkinAction?: ReactNode;
}) {
  const { t } = useLingui();
  const checkins = kpi.actual_source === "checkins";
  return (
    <div className="grid grid-cols-1 gap-2 rounded-xl border bg-card p-3">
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
      {checkinAction ? <div className="flex justify-end">{checkinAction}</div> : null}
    </div>
  );
}
