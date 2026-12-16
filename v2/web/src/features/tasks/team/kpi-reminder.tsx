import { Plural, useLingui } from "@lingui/react/macro";
import { Link } from "@tanstack/react-router";
import { ClockIcon, GaugeIcon, ListChecksIcon, PlusIcon } from "lucide-react";

import type { KpiWithObjective } from "@/api/generated/model/kpiWithObjective";
import { buttonVariants } from "@/components/ui/button";
import { canCheckin } from "@/features/my-kpis/components/kpis-to-update";
import { periodsToFillCount } from "@/features/my-kpis/fill-all";
import { StatusBadge } from "@/shared/display/status-badge";

export const KPI_REMINDER_MIN_H = "min-h-12 pointer-coarse:min-h-14";

export function KpiReminder({ items }: { items: readonly KpiWithObjective[] }) {
  const { t } = useLingui();
  if (items.length === 0) return null;
  const fillableRows = items.filter((row) => canCheckin(row.kpi));
  const fillable = fillableRows.reduce((sum, row) => sum + periodsToFillCount(row.kpi), 0);
  const overdue = items.some((row) => row.kpi.checkin_overdue);
  const single = fillableRows.length === 1 && fillable === 1 ? fillableRows[0] : undefined;
  const count = items.length;
  const name = single?.kpi.name;
  const actionClass = buttonVariants({
    variant: "outline",
    size: "sm",
    className: "pointer-coarse:h-11",
  });
  return (
    <section
      aria-label={t`KPIs to update`}
      className={`flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-xl border bg-card px-3 py-2 ${KPI_REMINDER_MIN_H}`}
    >
      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
        <GaugeIcon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
        <Link to="/my-kpis" className="font-medium underline-offset-4 hover:underline">
          <Plural value={count} one="# KPI to update" other="# KPIs to update" />
        </Link>
        {overdue ? (
          <StatusBadge tone="late" icon={ClockIcon}>
            {t`Actual overdue`}
          </StatusBadge>
        ) : null}
      </div>
      {single ? (
        <Link
          to="/my-kpis"
          search={{ kpi: single.kpi.id, checkin: "new" }}
          state={(prev) => ({ ...prev, palemoOverlay: "checkin" })}
          aria-label={t`Record actual for ${name}`}
          className={actionClass}
        >
          <PlusIcon aria-hidden="true" data-icon="inline-start" />
          {t`Record actual`}
        </Link>
      ) : fillable > 1 ? (
        <Link
          to="/my-kpis"
          search={{ checkin: "all" }}
          state={(prev) => ({ ...prev, palemoOverlay: "checkin" })}
          className={actionClass}
        >
          <ListChecksIcon aria-hidden="true" data-icon="inline-start" />
          {t`Fill all (${fillable})`}
        </Link>
      ) : null}
    </section>
  );
}
