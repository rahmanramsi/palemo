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
import { RiskStatusBadge, StatusBadge } from "@/shared/display/status-badge";
import { useFormat } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";

/** Units up to this length stay on the number's line ("1,250 pcs"); longer ones get their own. */
const INLINE_UNIT_MAX = 8;

/** Number with the KPI unit, e.g. "1,250 pcs" (Manrope tabular). */
export function KpiValue({ kpi, value }: { kpi: Kpi; value: number | null }) {
  const format = useFormat();
  if (value === null) return <span className="text-muted-foreground">–</span>;
  const unit = kpi.unit;
  // A "%" KPI uses the screen's percent format ("12%", next to Achievement "12%", W-10); the
  // stored value keeps its decimals in the title when rounding hides them.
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
  // A long unit goes on its own line, cut to 8rem (full text in `title`), so it never widens the
  // value column of the table or the mobile card.
  return (
    <span className="inline-grid max-w-full min-w-0 justify-items-end font-numeric tabular-nums">
      <span className="whitespace-nowrap">{format.number(value)}</span>
      <span title={unit} className="max-w-full truncate text-xs text-muted-foreground sm:max-w-32">
        {unit}
      </span>
    </span>
  );
}

/**
 * Actual value plus where it comes from (manual, automatic or check-ins, Q12): text, not only a
 * tooltip. Check-in KPIs add their check-in state ("Check-in late" / "Needs check-in") from the API flags.
 * `withLastCheckin` (a table without a "Last check-in" column): a labelled "Last check-in ‹period›"
 * line with the trend. The trend compares the last two check-ins, so it never sits directly under
 * the cumulative/aggregated Actual (BR5-01, JR5-01).
 */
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
          {t`Last check-in`}
          <KpiLastCheckinTrend kpi={kpi} empty={t`None`} className="text-foreground" />
        </span>
      ) : null}
      <KpiCheckinState kpi={kpi} />
    </span>
  );
}

/**
 * "Check-in late" (`checkin_overdue`) or "Needs check-in" (`checkin_due`); nothing otherwise. Not
 * plain "Late": that word is the risk bucket (year ended below 100%, RiskHelp), which a KPI with a
 * late check-in usually is not (JR4-01).
 */
export function KpiCheckinState({ kpi, className }: { kpi: Kpi; className?: string }) {
  const { t } = useLingui();
  if (kpi.checkin_overdue)
    return (
      <StatusBadge tone="late" icon={ClockIcon} {...(className ? { className } : {})}>
        {t`Check-in late`}
      </StatusBadge>
    );
  if (kpi.needs_checkin)
    return (
      <StatusBadge tone="at_risk" icon={ClockIcon} {...(className ? { className } : {})}>
        {t`Needs check-in`}
      </StatusBadge>
    );
  return null;
}

/** The "Monitoring" label of a KPI that is not scored (`Kpi.monitoring`, R3). */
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

/**
 * Achievement cell: the raw achievement, or "Not scored" for a monitoring KPI (R3: it has no
 * score; the API still sends a value for reference). Same rule as KPI detail.
 */
export function KpiScore({ kpi }: { kpi: Kpi }) {
  const { t } = useLingui();
  if (kpi.monitoring) return <span className="text-sm text-muted-foreground">{t`Not scored`}</span>;
  return <KpiAchievement kpi={kpi} />;
}

/**
 * Risk cell: the risk badge, or the "Monitoring" label for a monitoring KPI (its risk is always
 * `not_measured`, so "Not measured yet" next to an actual value would contradict it).
 */
export function KpiRisk({ kpi, className }: { kpi: Kpi; className?: string }) {
  if (kpi.monitoring) return <MonitoringBadge {...(className ? { className } : {})} />;
  return <RiskStatusBadge status={kpi.risk_status} />;
}

/**
 * KPI name with its direction. The name links to KPI detail (`/kpis/$kpiId`, contract-web.md §B1)
 * unless `link={false}`. `withMeta` (table): weight and PIC as secondary text under the name, so the
 * table keeps 6 columns and fits the content column at 1280 px (F-r3-003); a monitoring KPI has no
 * weight (its "Monitoring" label is in the risk column, `KpiRisk`).
 */
export function KpiName({
  kpi,
  withMeta = false,
  weightSlot,
  link = true,
}: {
  kpi: Kpi;
  withMeta?: boolean;
  /** Replaces the weight while weights are edited in place (F-r5-026). */
  weightSlot?: ReactNode;
  /** The name as a link to KPI detail (default). */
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
      {/* Labelled values in a wrapping row, no middle-dot chain (W-1, W-22, F-r4-034). */}
      <span className="flex flex-wrap gap-x-3 gap-y-0.5 text-xs font-normal text-muted-foreground">
        <span>{i18n._(directionLabels[kpi.direction])}</span>
        {withMeta ? (
          <>
            {/* A monitoring KPI has no weight; its "Monitoring" label is in the risk column. */}
            {kpi.monitoring
              ? null
              : (weightSlot ?? (
                  <span className="whitespace-nowrap">
                    {t`Weight`}{" "}
                    <span className="font-numeric text-foreground tabular-nums">{weight}</span>
                  </span>
                ))}
            {/* Label + value like Weight, so an empty value is "None" (glossary, F-r7-058). */}
            <span className="min-w-0 [overflow-wrap:anywhere]">
              {t`Person in charge`}{" "}
              {kpi.pic ? <span className="text-foreground">{kpi.pic.name}</span> : t`None`}
            </span>
          </>
        ) : null}
      </span>
    </span>
  );
}

/**
 * Target with the starting value under it ("From 0"): one column instead of two (F-r3-003). Uses
 * `target_value`/`baseline_value` (null = none; the legacy fields read 0).
 */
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

/** Target or "None" (monitoring KPI without a target). */
export function KpiTargetValue({ kpi }: { kpi: Kpi }) {
  const { t } = useLingui();
  return kpi.target_value === null ? (
    <span className="text-muted-foreground">{t`None`}</span>
  ) : (
    <KpiValue kpi={kpi} value={kpi.target_value} />
  );
}

/** Starting value or "None". */
export function KpiBaselineValue({ kpi }: { kpi: Kpi }) {
  const { t } = useLingui();
  return kpi.baseline_value === null ? (
    <span className="text-muted-foreground">{t`None`}</span>
  ) : (
    <KpiValue kpi={kpi} value={kpi.baseline_value} />
  );
}

/** Value under a "Person in charge" label or header: empty = "None", not the label again (W-22). */
export function KpiPic({ kpi }: { kpi: Kpi }) {
  const { t } = useLingui();
  return kpi.pic ? (
    <span className="[overflow-wrap:anywhere]">{kpi.pic.name}</span>
  ) : (
    <span className="text-muted-foreground">{t`None`}</span>
  );
}

export function KpiWeight({ kpi }: { kpi: Kpi }) {
  const format = useFormat();
  return <span className="font-numeric tabular-nums">{format.percent(kpi.weight)}</span>;
}

/**
 * "Last check-in" value: the PERIOD of the latest check-in (`last_checkin_period`, the API's), not
 * the date it was entered (JR4-02: values entered today for an old period read as up to date).
 * The entry date (`last_checkin_at`) is in the tooltip. Without a check-in: `empty`.
 */
export function KpiLastCheckin({
  kpi,
  empty,
  className,
}: {
  kpi: Kpi;
  /** The screen's empty marker, e.g. "None" or "No check-in". */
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

/**
 * "Last check-in" period with the trend against the check-in before it (both the API's): the one
 * place the trend is shown (BR5-01). `showEntered` (detail screens): the entry date as visible text,
 * not only in the tooltip (BR5-02).
 */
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

/** Mobile card (UX §9.6) with every column of the table, plus the last check-in (PLAN §4). */
export function KpiCard({
  kpi,
  actions,
  weightSlot,
  checkinAction,
}: {
  kpi: Kpi;
  actions?: ReactNode;
  /** The weight field while weights are edited in place (F-r5-026). */
  weightSlot?: ReactNode;
  /** "Add check-in" button for a check-in KPI the caller may fill. */
  checkinAction?: ReactNode;
}) {
  const { t } = useLingui();
  const format = useFormat();
  const checkins = kpi.actual_source_v2 === "checkins";
  return (
    <div className="grid grid-cols-1 gap-3 rounded-xl border bg-card p-3">
      <div className="flex items-start justify-between gap-2">
        <KpiName kpi={kpi} />
        {actions}
      </div>
      <KpiScore kpi={kpi} />
      <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
        <dt className="text-muted-foreground">{t`Starting value`}</dt>
        <dd className="min-w-0 text-right">
          <KpiBaselineValue kpi={kpi} />
        </dd>
        <dt className="text-muted-foreground">{t`Target`}</dt>
        <dd className="min-w-0 text-right">
          <KpiTargetValue kpi={kpi} />
        </dd>
        <dt className="text-muted-foreground">{t`Actual`}</dt>
        <dd className="min-w-0 text-right">
          <KpiActual kpi={kpi} />
        </dd>
        {checkins ? (
          <>
            <dt className="text-muted-foreground">{t`Last check-in`}</dt>
            <dd className="flex min-w-0 justify-end text-right">
              <KpiLastCheckinTrend kpi={kpi} empty={t`None`} className="justify-end" />
            </dd>
          </>
        ) : null}
        {/* Editing weights: the field in the weight's own row, so nothing in the card moves
            around (D-7, F-r6-019); its label is visually hidden, this row's term shows it. A
            monitoring KPI has no weight. */}
        {kpi.monitoring ? null : (
          <>
            <dt className={cn("text-muted-foreground", weightSlot && "self-center")}>
              {t`Weight`}
            </dt>
            <dd className="flex min-w-0 justify-end text-right">
              {weightSlot ?? <KpiWeight kpi={kpi} />}
            </dd>
          </>
        )}
        <dt className="text-muted-foreground">{t`Person in charge`}</dt>
        <dd className="min-w-0 text-right">
          <KpiPic kpi={kpi} />
        </dd>
      </dl>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <KpiRisk kpi={kpi} />
        {checkinAction}
      </div>
    </div>
  );
}
