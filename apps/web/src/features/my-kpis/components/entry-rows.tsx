import { Trans, useLingui } from "@lingui/react/macro";
import { Link } from "@tanstack/react-router";
import { GaugeIcon } from "lucide-react";
import type { ReactNode } from "react";

import type { Kpi } from "@/api/generated/model/kpi";
import type { KpiObjectiveRef } from "@/api/generated/model/kpiObjectiveRef";
import type { KpiWithObjective } from "@/api/generated/model/kpiWithObjective";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useThisYear } from "@/features/dashboard/components/dashboard-controls";
import { LastValue, ShortValue, ValueWithUnit } from "@/features/my-kpis/components/entry-value";
import { rowGridClass, wideOnlyClass } from "@/features/my-kpis/components/row-grid";
import { useEntry } from "@/features/my-kpis/components/use-entry";
import type { EntryTarget, SheetRow } from "@/features/my-kpis/entry-state";
import type { RowAddress } from "@/features/my-kpis/selection";
import type { EntrySheet } from "@/features/my-kpis/use-entry-sheet";
import { isKpiLate, KpiWeight } from "@/features/objectives/components/kpi-cells";
import { countsUpToTarget } from "@/features/objectives/counts-up";
import { usePeriodText } from "@/features/objectives/kpi-list-queries";
import { ProgressBar } from "@/shared/display/progress-bar";
import { LateBadge, StatusBadge } from "@/shared/display/status-badge";
import { useFormat } from "@/shared/lib/format";
import { isPlainClick } from "@/shared/lib/plain-click";
import { cn } from "@/shared/lib/utils";

export interface RowOpening {
  selectedKey: string | null;
  year: number | undefined;
  open: (address: RowAddress, byKeyboard: boolean) => void;
  prefetch: (kpiId: string) => void;
}

function RowFrame({
  anchor,
  kpiId,
  selected,
  children,
}: {
  anchor: string;
  kpiId: string;
  selected: boolean;
  children: ReactNode;
}) {
  return (
    <li
      data-entry-anchor={anchor}
      data-entry-kpi={kpiId}
      className={cn(
        "@container/entry",
        selected ? "bg-selected" : "pointer-fine:hover:bg-muted/50",
      )}
    >
      {children}
    </li>
  );
}

function KpiName({
  kpi,
  objective,
  rowKey,
  address,
  opening,
  tags,
  children,
}: {
  kpi: Kpi;
  objective: KpiObjectiveRef;
  rowKey: string;
  address: RowAddress;
  opening: RowOpening;
  tags: ReactNode;
  children: ReactNode;
}) {
  const thisYear = useThisYear();
  const selected = opening.selectedKey === rowKey;
  const prefetch = () => opening.prefetch(kpi.id);
  return (
    <Link
      to="/my-kpis"
      search={{ year: opening.year, ...address }}
      resetScroll={false}
      data-row-link={rowKey}
      aria-current={selected ? "true" : undefined}
      onMouseEnter={prefetch}
      onFocus={prefetch}
      onClick={(event) => {
        if (!isPlainClick(event)) return;
        event.preventDefault();
        opening.open(address, event.detail === 0);
      }}
      className="col-span-full flex min-h-11 min-w-0 items-start gap-2 rounded-md pb-1 text-sm/5 outline-offset-2 @lg/sheet:col-span-1"
    >
      <GaugeIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
          <span className="min-w-0 font-medium [overflow-wrap:anywhere]">{kpi.name}</span>
          {tags}
          {objective.year === thisYear ? null : (
            <span className="text-[0.8125rem]/5 text-muted-foreground tabular-nums">
              {objective.year}
            </span>
          )}
        </span>
        <span
          title={objective.name}
          className="hidden truncate text-[0.8125rem]/5 text-muted-foreground @4xl/sheet:block"
        >
          {objective.name}
        </span>
        <span className="flex flex-wrap gap-x-2.5 text-[0.8125rem]/5 text-muted-foreground tabular-nums @4xl/sheet:hidden">
          {children}
        </span>
      </span>
    </Link>
  );
}

function TargetAndLast({ kpi }: { kpi: Kpi }) {
  const { t } = useLingui();
  return (
    <>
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
    </>
  );
}

function ActualAndTarget({ kpi }: { kpi: Kpi }) {
  const { t } = useLingui();
  if (kpi.actual === null)
    return kpi.target_value === null ? (
      <span className="text-muted-foreground">{t`No actual`}</span>
    ) : (
      <span className="text-muted-foreground">
        {t`Target`} <ValueWithUnit kpi={kpi} value={kpi.target_value} />
      </span>
    );
  if (kpi.target_value === null) return <ValueWithUnit kpi={kpi} value={kpi.actual} />;
  const actual = <ShortValue kpi={kpi} value={kpi.actual} />;
  const target = <ValueWithUnit kpi={kpi} value={kpi.target_value} />;
  return countsUpToTarget(kpi) ? (
    <Trans>
      {actual} of {target}
    </Trans>
  ) : (
    <Trans>
      {actual}, target {target}
    </Trans>
  );
}

function Figures({ kpi }: { kpi: Kpi }) {
  const { t } = useLingui();
  const name = kpi.name;
  return (
    <>
      <span className={wideOnlyClass}>
        {kpi.monitoring ? null : (
          <ProgressBar
            value={kpi.achievement}
            label={t`Achievement of ${name}`}
            className="flex-1"
          />
        )}
      </span>
      <span className={cn(wideOnlyClass, "justify-end text-sm/5")}>
        {kpi.monitoring ? null : <KpiWeight kpi={kpi} />}
      </span>
      <span className={wideOnlyClass}>
        <span className="line-clamp-3 min-w-0 text-sm/5 tabular-nums [overflow-wrap:anywhere]">
          <span className="sr-only">{t`Actual and target`}: </span>
          <ActualAndTarget kpi={kpi} />
        </span>
      </span>
    </>
  );
}

function EntryMore({ alert, panel }: { alert: ReactNode; panel: ReactNode }) {
  if (!alert && !panel) return null;
  return (
    <div className="col-span-full grid grid-cols-1 gap-3 pt-1 pb-2 @4xl/sheet:ps-6">
      {alert}
      {panel}
    </div>
  );
}

export function DueRow({
  row,
  sheet,
  opening,
}: {
  row: SheetRow;
  sheet: EntrySheet;
  opening: RowOpening;
}) {
  const { t } = useLingui();
  const { target, stillDue } = row;
  const { key, kpi, objective, overdue, period } = target;
  const { input, attach, alert, panel } = useEntry(target, sheet, stillDue);
  return (
    <RowFrame anchor={key} kpiId={kpi.id} selected={opening.selectedKey === key}>
      <div className={cn(rowGridClass, "pt-2.5 pb-1")}>
        <KpiName
          kpi={kpi}
          objective={objective}
          rowKey={key}
          address={{ kpi: kpi.id, at: period.start }}
          opening={opening}
          tags={overdue ? <StatusBadge tone="late">{t`Overdue`}</StatusBadge> : null}
        >
          <TargetAndLast kpi={kpi} />
        </KpiName>
        <Figures kpi={kpi} />
        <div className="min-w-0">{input}</div>
        {attach}
        <EntryMore alert={alert} panel={panel} />
      </div>
    </RowFrame>
  );
}

function EarlyEntry({ target, sheet }: { target: EntryTarget; sheet: EntrySheet }) {
  const { t } = useLingui();
  const { input, attach, alert, panel } = useEntry(target, sheet, true);
  return (
    <>
      <div className="min-w-0">{input}</div>
      {attach}
      <EntryMore alert={alert} panel={panel} />
      <div className="col-span-full flex justify-end pb-1">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="pointer-coarse:h-11"
          disabled={sheet.saving}
          onClick={() => sheet.closeEarly(target.key)}
        >
          {t`Cancel`}
        </Button>
      </div>
    </>
  );
}

export function OtherRow({
  item,
  sheet,
  opening,
}: {
  item: KpiWithObjective;
  sheet: EntrySheet;
  opening: RowOpening;
}) {
  const { t } = useLingui();
  const format = useFormat();
  const periodText = usePeriodText();
  const { kpi, objective } = item;
  const target = sheet.earlyOf(kpi.id);
  const open = target !== undefined && sheet.isOpen(target.key);
  const name = kpi.name;
  const period = target ? periodText(target.period.label, true) : "";
  const shortPeriod = target ? periodText(target.period.label) : "";
  const fromTasks =
    kpi.actual_source === "tasks_done" || kpi.actual_source === "tasks_done_percent";
  return (
    <RowFrame anchor={`other-${kpi.id}`} kpiId={kpi.id} selected={opening.selectedKey === kpi.id}>
      <div className={cn(rowGridClass, "py-2")}>
        <KpiName
          kpi={kpi}
          objective={objective}
          rowKey={kpi.id}
          address={{ kpi: kpi.id }}
          opening={opening}
          tags={
            <>
              {isKpiLate(kpi) ? <LateBadge /> : null}
              {kpi.monitoring ? <Badge variant="outline">{t`Monitoring only`}</Badge> : null}
            </>
          }
        >
          {kpi.monitoring ? null : (
            <span>
              {t`Achievement`} {kpi.achievement === null ? "–" : format.percent(kpi.achievement)}
            </span>
          )}
          {fromTasks ? (
            <>
              {kpi.actual === null ? null : <ValueWithUnit kpi={kpi} value={kpi.actual} />}
              <span>{t`from tasks`}</span>
            </>
          ) : (
            <TargetAndLast kpi={kpi} />
          )}
        </KpiName>
        <Figures kpi={kpi} />
        {open ? (
          <EarlyEntry target={target} sheet={sheet} />
        ) : target ? (
          <div className="col-span-full flex min-h-9 items-center justify-end @lg/sheet:col-span-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="pointer-coarse:h-11"
              aria-label={t`Fill in ${period}, ${name}`}
              data-entry-open={target.key}
              onClick={() => sheet.openEarly(target.key)}
            >
              {t`Fill in ${shortPeriod}`}
            </Button>
          </div>
        ) : fromTasks ? (
          <span
            className={cn(wideOnlyClass, "col-span-2 text-[0.8125rem] text-muted-foreground")}
          >{t`From tasks`}</span>
        ) : null}
      </div>
    </RowFrame>
  );
}
