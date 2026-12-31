import { useLingui } from "@lingui/react/macro";
import type { ReactNode } from "react";

import type { Kpi } from "@/api/generated/model/kpi";
import type { KpiWithObjective } from "@/api/generated/model/kpiWithObjective";
import { Button } from "@/components/ui/button";
import { useThisYear } from "@/features/dashboard/components/dashboard-controls";
import { LastValue, ShortValue } from "@/features/my-kpis/components/entry-value";
import { useEntry } from "@/features/my-kpis/components/use-entry";
import type { EntryTarget, SheetRow } from "@/features/my-kpis/entry-state";
import type { EntrySheet } from "@/features/my-kpis/use-entry-sheet";
import { isKpiLate, KpiValue } from "@/features/objectives/components/kpi-cells";
import { usePeriodText } from "@/features/objectives/kpi-list-queries";
import { LateBadge } from "@/shared/display/status-badge";
import { useFormat } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";
import { useListRow } from "@/shared/list-reader/context";
import { ListRowLink } from "@/shared/list-reader/list-row";

function RowFrame({
  anchor,
  kpiId,
  children,
}: {
  anchor: string;
  kpiId: string;
  children: ReactNode;
}) {
  const { selected, single } = useListRow();
  return (
    <li
      data-entry-anchor={anchor}
      data-entry-kpi={kpiId}
      data-selected={selected || undefined}
      className={cn(
        "@container/entry relative rounded-lg max-md:rounded-none",
        selected && !single ? "bg-selected" : null,
      )}
    >
      {children}
    </li>
  );
}

function EntryFacts({ kpi, children }: { kpi: Kpi; children?: ReactNode }) {
  const { t } = useLingui();
  return (
    <span className="flex flex-wrap gap-x-2.5 text-[0.8125rem]/5 text-muted-foreground tabular-nums">
      {children}
      {kpi.target_value === null ? null : (
        <span className="min-w-0">
          {t`Target`} <ShortValue kpi={kpi} value={kpi.target_value} />
        </span>
      )}
      {kpi.trend ? (
        <span className="min-w-0">
          <LastValue kpi={kpi} />
        </span>
      ) : null}
    </span>
  );
}

function EntryMore({ alert, panel }: { alert: ReactNode; panel: ReactNode }) {
  if (!alert && !panel) return null;
  return (
    <div className="col-span-full grid grid-cols-1 gap-3 pt-1 pb-2">
      {alert}
      {panel}
    </div>
  );
}

export function DueRow({ row, sheet }: { row: SheetRow; sheet: EntrySheet }) {
  const { t } = useLingui();
  const { target, stillDue } = row;
  const { kpi, objective, overdue } = target;
  const thisYear = useThisYear();
  const { input, attach, alert, panel } = useEntry(target, sheet, stillDue);
  return (
    <RowFrame anchor={target.key} kpiId={kpi.id}>
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-2 @md/entry:grid-cols-[minmax(0,1fr)_11rem_auto] pointer-coarse:@md/entry:grid-cols-[minmax(0,1fr)_17rem_auto]">
        <ListRowLink className="col-span-full min-h-0 items-start pt-2.5 pb-1.5 max-md:min-h-11 max-md:pt-2.5 max-md:pb-1.5 @md/entry:col-span-1">
          <span className="min-w-0 flex-1">
            <span className="line-clamp-3 text-sm/5 font-medium [overflow-wrap:anywhere]">
              {kpi.name}
            </span>
            <EntryFacts kpi={kpi}>
              {overdue ? (
                <span className="font-semibold text-status-late">{t`Overdue`}</span>
              ) : null}
              {objective.year === thisYear ? null : <span>{objective.year}</span>}
            </EntryFacts>
          </span>
        </ListRowLink>
        <div className="min-w-0 ps-2.5 pb-1 max-md:ps-4 @md/entry:pt-2.5">{input}</div>
        <div className="pe-1.5 max-md:pe-2.5 @md/entry:pt-2.5">{attach}</div>
        {alert || panel ? (
          <div className="col-span-full px-2.5 max-md:px-4">
            <EntryMore alert={alert} panel={panel} />
          </div>
        ) : null}
      </div>
    </RowFrame>
  );
}

function EarlyEntry({ target, sheet }: { target: EntryTarget; sheet: EntrySheet }) {
  const { t } = useLingui();
  const { input, attach, alert, panel } = useEntry(target, sheet, true);
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-start gap-x-1 ps-2.5 pe-1.5 pt-1 pb-1 max-md:ps-4 max-md:pe-2.5">
      <div className="min-w-0">{input}</div>
      {attach}
      <Button
        type="button"
        variant="ghost"
        className="px-2"
        disabled={sheet.saving}
        onClick={() => sheet.closeEarly(target.key)}
      >
        {t`Cancel`}
      </Button>
      <EntryMore alert={alert} panel={panel} />
    </div>
  );
}

function OtherAchievement({ kpi }: { kpi: Kpi }) {
  const { t } = useLingui();
  const format = useFormat();
  if (kpi.monitoring)
    return (
      <span className="shrink-0 text-[0.8125rem]/5 text-muted-foreground">{t`Monitoring only`}</span>
    );
  return (
    <span className="max-w-[45%] shrink-0 text-end text-sm/5 tabular-nums [overflow-wrap:anywhere]">
      <span className="sr-only">{t`Achievement`} </span>
      {kpi.achievement === null ? "–" : format.percent(kpi.achievement)}
    </span>
  );
}

export function OtherRow({ item, sheet }: { item: KpiWithObjective; sheet: EntrySheet }) {
  const { t } = useLingui();
  const periodText = usePeriodText();
  const { kpi } = item;
  const target = sheet.earlyOf(kpi.id);
  const open = target !== undefined && sheet.isOpen(target.key);
  const name = kpi.name;
  const period = target ? periodText(target.period.label, true) : "";
  const fromTasks =
    kpi.actual_source === "tasks_done" || kpi.actual_source === "tasks_done_percent";
  return (
    <RowFrame anchor={`other-${kpi.id}`} kpiId={kpi.id}>
      <div className="flex items-center">
        <ListRowLink className="min-h-13 items-center py-1.5 max-md:min-h-13 max-md:py-1.5">
          <span className="min-w-0 flex-1">
            <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span className="line-clamp-3 min-w-0 text-sm/5 font-medium [overflow-wrap:anywhere]">
                {name}
              </span>
              {isKpiLate(kpi) ? <LateBadge /> : null}
            </span>
            {fromTasks ? (
              <span className="flex flex-wrap gap-x-2.5 text-[0.8125rem]/5 text-muted-foreground tabular-nums">
                {kpi.actual === null ? null : <KpiValue kpi={kpi} value={kpi.actual} />}
                <span>{t`from tasks`}</span>
              </span>
            ) : (
              <EntryFacts kpi={kpi} />
            )}
          </span>
          <OtherAchievement kpi={kpi} />
        </ListRowLink>
        {target && !open ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="me-2.5 pointer-coarse:h-11 max-md:me-4"
            aria-label={t`Fill in ${period}, ${name}`}
            data-entry-open={target.key}
            onClick={() => sheet.openEarly(target.key)}
          >
            {t`Fill in`}
          </Button>
        ) : null}
      </div>
      {open ? <EarlyEntry target={target} sheet={sheet} /> : null}
    </RowFrame>
  );
}
