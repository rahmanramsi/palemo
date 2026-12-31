import { useLingui } from "@lingui/react/macro";
import { BotIcon, ClockIcon } from "lucide-react";
import { Fragment, type ReactNode } from "react";

import type { Kpi } from "@/api/generated/model/kpi";
import { KpiTrendIndicator } from "@/features/objectives/components/kpi-trend";
import { usePeriodText } from "@/features/objectives/kpi-list-queries";
import { KpiLink } from "@/shared/display/kpi-link";
import { ProgressBar } from "@/shared/display/progress-bar";
import { LateBadge, nameWithBadgeClass, StatusBadge } from "@/shared/display/status-badge";
import { useFormat } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";
import { PicAvatars } from "@/shared/display/pic-avatars";

const INLINE_UNIT_MAX = 8;

const UNBROKEN_NUMBER_MAX = 12;
const beforeThousands = /(?<=[.,\u00a0\u202f])(?=\d{3})/;

function LongNumber({ children }: { children: string }) {
  if (children.length <= UNBROKEN_NUMBER_MAX) return children;
  return children.split(beforeThousands).map((part, index) => (
    <Fragment key={index}>
      {index > 0 ? <wbr /> : null}
      {part}
    </Fragment>
  ));
}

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
      <span className="font-numeric break-words tabular-nums">
        <LongNumber>{format.number(value)}</LongNumber>
        {unit ? <span className="text-muted-foreground"> {unit}</span> : null}
      </span>
    );
  }
  return (
    <span className="inline-grid max-w-full min-w-0 grid-cols-[minmax(0,1fr)] justify-items-end font-numeric tabular-nums">
      <span className="max-w-full break-words">
        <LongNumber>{format.number(value)}</LongNumber>
      </span>
      <span title={unit} className="max-w-[min(100%,8rem)] truncate text-xs text-muted-foreground">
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

export function KpiNotScored() {
  const { t } = useLingui();
  return <span className="sr-only">{t`Not scored`}</span>;
}

export function KpiScore({ kpi }: { kpi: Kpi }) {
  return kpi.monitoring ? <KpiNotScored /> : <KpiAchievement kpi={kpi} />;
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

export function KpiName({ kpi, link = true }: { kpi: Kpi; link?: boolean }) {
  return (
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
    <PicAvatars people={kpi.pics} withName={kpi.pics.length === 1} />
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
  editingWeights = false,
  checkinAction,
}: {
  kpi: Kpi;
  actions?: ReactNode;
  weightSlot?: ReactNode;
  editingWeights?: boolean;
  checkinAction?: ReactNode;
}) {
  const { t } = useLingui();
  const checkins = kpi.actual_source === "checkins";
  return (
    <div className="grid grid-cols-1 gap-2 rounded-xl border bg-card p-3">
      <div className="flex items-start justify-between gap-2">
        <KpiName kpi={kpi} />
        {weightSlot ?? <div className={cn(editingWeights && "invisible")}>{actions}</div>}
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
      </dl>
      {checkinAction ? (
        <div className={cn("flex justify-end", editingWeights && "invisible")}>{checkinAction}</div>
      ) : null}
    </div>
  );
}
