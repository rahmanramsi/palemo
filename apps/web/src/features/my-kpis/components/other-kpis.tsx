import { useLingui } from "@lingui/react/macro";
import type { ReactNode } from "react";

import type { Kpi } from "@/api/generated/model/kpi";
import type { KpiWithObjective } from "@/api/generated/model/kpiWithObjective";
import { Button } from "@/components/ui/button";
import { LastValue, ShortValue } from "@/features/my-kpis/components/entry-value";
import { useEntry } from "@/features/my-kpis/components/use-entry";
import type { EntryTarget } from "@/features/my-kpis/entry-state";
import type { EntrySheet } from "@/features/my-kpis/use-entry-sheet";
import { isKpiLate, KpiAchievement } from "@/features/objectives/components/kpi-cells";
import { usePeriodText } from "@/features/objectives/kpi-list-queries";
import { ListCard } from "@/shared/components/list-card";
import { KpiLink } from "@/shared/display/kpi-link";
import { LateBadge } from "@/shared/display/status-badge";

function OtherKpiFacts({ kpi }: { kpi: Kpi }) {
  const { t } = useLingui();
  if (kpi.actual_source === "tasks_done" || kpi.actual_source === "tasks_done_percent")
    return <span className="text-muted-foreground"> · {t`from tasks`}</span>;
  return null;
}

function EarlyEntry({ target, sheet }: { target: EntryTarget; sheet: EntrySheet }) {
  const { t } = useLingui();
  const { kpi } = target;
  const { input, attach, alert, panel } = useEntry(target, sheet, true);
  return (
    <div className="col-span-full grid gap-2 pb-2">
      <div className="flex flex-wrap items-start justify-end gap-x-3 gap-y-0">
        <span className="flex flex-wrap gap-x-4 pt-2 text-muted-foreground">
          {kpi.target_value === null ? null : (
            <span>
              {t`Target`} <ShortValue kpi={kpi} value={kpi.target_value} />
            </span>
          )}
          {kpi.trend ? (
            <span>
              <LastValue kpi={kpi} />
            </span>
          ) : null}
        </span>
        <div className="w-44 md:w-56">{input}</div>
        {attach}
        <Button
          type="button"
          variant="ghost"
          disabled={sheet.saving}
          onClick={() => sheet.closeEarly(target.key)}
        >
          {t`Cancel`}
        </Button>
      </div>
      {alert}
      {panel}
    </div>
  );
}

function OtherKpiRow({ kpi, sheet }: { kpi: Kpi; sheet: EntrySheet }) {
  const { t } = useLingui();
  const periodText = usePeriodText();
  const target = sheet.earlyOf(kpi.id);
  const open = target !== undefined && sheet.isOpen(target.key);
  const name = kpi.name;
  const period = target ? periodText(target.period.label, true) : "";
  return (
    <li
      data-entry-anchor={`other-${kpi.id}`}
      data-entry-kpi={kpi.id}
      className="grid min-h-11 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 border-t px-4 py-1.5 text-sm md:grid-cols-[minmax(0,1fr)_12rem_4.5rem] md:gap-x-4 @6xl/kpis:grid-cols-[minmax(0,5fr)_minmax(0,4fr)_4.5rem]"
    >
      <span className="min-w-0 [overflow-wrap:anywhere]">
        <KpiLink kpiId={kpi.id}>{name}</KpiLink>
        <OtherKpiFacts kpi={kpi} />
        {isKpiLate(kpi) ? (
          <span className="ms-2 inline-flex align-middle">
            <LateBadge />
          </span>
        ) : null}
      </span>
      <span className="max-md:hidden">{kpi.monitoring ? null : <KpiAchievement kpi={kpi} />}</span>
      <span className="justify-self-end">
        {target && !open ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="pointer-coarse:h-11"
            aria-label={t`Fill in ${period}, ${name}`}
            data-entry-open={target.key}
            onClick={() => sheet.openEarly(target.key)}
          >
            {t`Fill in`}
          </Button>
        ) : null}
      </span>
      {open ? <EarlyEntry target={target} sheet={sheet} /> : null}
    </li>
  );
}

export function OtherKpis({
  items,
  sheet,
  more,
}: {
  items: readonly KpiWithObjective[];
  sheet: EntrySheet;
  more: ReactNode;
}) {
  const { t } = useLingui();
  if (items.length === 0) return null;
  return (
    <ListCard id="other-kpis-heading" title={t`Other KPIs`} data-entry-section="">
      <ul>
        {items.map(({ kpi }) => (
          <OtherKpiRow key={kpi.id} kpi={kpi} sheet={sheet} />
        ))}
      </ul>
      {more ? <div className="px-4 pb-4 empty:hidden">{more}</div> : null}
    </ListCard>
  );
}
