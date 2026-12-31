import { useLingui } from "@lingui/react/macro";
import { Link } from "@tanstack/react-router";
import { ChevronRightIcon, ClockIcon, PlusIcon } from "lucide-react";

import type { KpiSummary } from "@/api/generated/model/kpiSummary";
import type { Objective } from "@/api/generated/model/objective";
import { Button, buttonVariants } from "@/components/ui/button";
import { canAddKpi } from "@/features/objectives/can-add-kpi";
import { isKpiLate } from "@/features/objectives/components/kpi-cells";
import { GoalLink } from "@/features/objectives/goals/goal-link";
import { ObjectiveMenu, useKpiFormLink } from "@/features/objectives/goals/goal-menus";
import { useActualText } from "@/features/objectives/goals/use-actual-text";
import { ProgressBar } from "@/shared/display/progress-bar";
import { LateBadge, nameWithBadgeClass, StatusBadge } from "@/shared/display/status-badge";
import { useFormat } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";

const actualCell = "hidden @xl/goals:table-cell";
const barCell = "hidden @md/goals:table-cell";
const touchName =
  "relative pointer-coarse:[&_a]:after:absolute pointer-coarse:[&_a]:after:inset-0 pointer-coarse:[&_a]:after:content-['']";
const headClass = "h-9 text-[0.8125rem] font-normal text-muted-foreground";

function PercentCell({ value, strong = false }: { value: number | null; strong?: boolean }) {
  const format = useFormat();
  return (
    <td className={cn("ps-3 text-end align-middle tabular-nums", strong ? "font-semibold" : "")}>
      {value === null ? "–" : format.percent(value)}
    </td>
  );
}

function BarCell({ value, label }: { value: number | null; label: string }) {
  return (
    <td className={cn("ps-4 align-middle", barCell)}>
      {value === null ? null : <ProgressBar value={value} label={label} showValue={false} />}
    </td>
  );
}

function KpiState({ kpi }: { kpi: KpiSummary }) {
  const { t } = useLingui();
  return (
    <>
      {kpi.checkin_overdue ? (
        <StatusBadge tone="late" icon={ClockIcon}>
          {t`Actual overdue`}
        </StatusBadge>
      ) : kpi.needs_checkin ? (
        <StatusBadge tone="warning" icon={ClockIcon}>
          {t`Actual due`}
        </StatusBadge>
      ) : null}
      {isKpiLate(kpi) ? <LateBadge /> : null}
    </>
  );
}

function KpiRow({ kpi }: { kpi: KpiSummary }) {
  const { t } = useLingui();
  const format = useFormat();
  const actualText = useActualText()(kpi);
  const name = kpi.name;
  return (
    <tr data-kpi-row={kpi.id} className="h-10.5 pointer-coarse:h-11">
      <th scope="row" className="ps-7 text-start align-middle font-normal pointer-coarse:ps-11">
        <div className={cn("grid gap-0.5 py-1.5", touchName)}>
          <span className={nameWithBadgeClass}>
            <GoalLink target={{ kind: "kpi", id: kpi.id }} className="line-clamp-2">
              {name}
            </GoalLink>
            <KpiState kpi={kpi} />
          </span>
          <span className="text-[0.8125rem] [overflow-wrap:anywhere] text-muted-foreground tabular-nums @xl/goals:hidden">
            {actualText}
          </span>
        </div>
      </th>
      <td
        className={cn(
          "ps-3 text-end align-middle text-[0.8125rem] [overflow-wrap:anywhere] text-muted-foreground tabular-nums",
          actualCell,
        )}
      >
        {actualText}
      </td>
      <td
        className={cn(
          "ps-3 text-end align-middle text-[0.8125rem] text-muted-foreground tabular-nums",
          actualCell,
        )}
      >
        {kpi.monitoring ? "–" : format.percent(kpi.weight)}
      </td>
      <BarCell value={kpi.monitoring ? null : kpi.achievement} label={t`Achievement of ${name}`} />
      <PercentCell value={kpi.monitoring ? null : kpi.achievement} />
      <td />
    </tr>
  );
}

function Coverage({ objective }: { objective: Objective }) {
  const { t } = useLingui();
  const format = useFormat();
  const measured = objective.measured_kpi_count;
  const scored = objective.scored_kpi_count;
  if (measured === 0 || measured >= scored) return null;
  const partText = format.number(measured);
  const wholeText = format.number(scored);
  const measuredText = t`${partText} of ${wholeText}`;
  return (
    <span className="text-xs text-muted-foreground tabular-nums">
      {t`Measured KPIs ${measuredText}`}
    </span>
  );
}

function ObjectiveRows({
  objective,
  open,
  onToggle,
}: {
  objective: Objective;
  open: boolean;
  onToggle: () => void;
}) {
  const { t } = useLingui();
  const addKpi = useKpiFormLink(objective.id);
  const { name, kpis } = objective;
  const count = kpis.length;
  const addable = canAddKpi(objective);
  const expandable = count > 0 || addable;
  const kpisId = `objective-${objective.id}-kpis`;
  return (
    <>
      <tbody>
        <tr data-objective-row={objective.id} className="h-12 border-t">
          <th scope="row" className="text-start align-middle font-normal">
            <span className="flex items-center">
              {expandable ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  className="-ms-1 shrink-0 text-muted-foreground aria-expanded:bg-transparent pointer-coarse:size-11"
                  aria-expanded={open}
                  aria-controls={kpisId}
                  aria-label={t`KPIs of ${name}, ${count}`}
                  onClick={onToggle}
                >
                  <ChevronRightIcon
                    aria-hidden="true"
                    className={cn(
                      "transition-transform duration-150 motion-reduce:transition-none rtl:-scale-x-100",
                      open && "rotate-90",
                    )}
                  />
                </Button>
              ) : (
                <span aria-hidden="true" className="-ms-1 size-7 shrink-0 pointer-coarse:size-11" />
              )}
              <span className={cn("grid min-w-0 flex-1 gap-0.5 ps-1 py-1.5", touchName)}>
                <span className={nameWithBadgeClass}>
                  <GoalLink
                    target={{ kind: "objective", id: objective.id }}
                    className="line-clamp-2 font-medium"
                  >
                    {name}
                  </GoalLink>
                  {objective.risk_status === "late" ? <LateBadge /> : null}
                </span>
                <Coverage objective={objective} />
              </span>
            </span>
          </th>
          <td className={actualCell} />
          <td className={actualCell} />
          <BarCell value={objective.achievement} label={t`Achievement of ${name}`} />
          <PercentCell value={objective.achievement} strong />
          <td className="text-end align-middle">
            <ObjectiveMenu objective={objective} without={["add-kpi"]} />
          </td>
        </tr>
      </tbody>
      <tbody id={kpisId} hidden={!open}>
        {open ? (
          <>
            {kpis.map((kpi) => (
              <KpiRow key={kpi.id} kpi={kpi} />
            ))}
            {addable ? (
              <tr>
                <td className="pb-2 ps-4 pointer-coarse:ps-8">
                  <Link
                    {...addKpi}
                    aria-label={t`Add KPI to ${name}`}
                    className={buttonVariants({
                      variant: "ghost",
                      className: "text-muted-foreground",
                    })}
                  >
                    <PlusIcon aria-hidden="true" data-icon="inline-start" />
                    {t`Add KPI`}
                  </Link>
                </td>
                <td className={actualCell} />
                <td className={actualCell} />
                <td className={barCell} />
                <td />
                <td />
              </tr>
            ) : null}
          </>
        ) : null}
      </tbody>
    </>
  );
}

export function ObjectiveTable({
  caption,
  objectives,
  isOpen,
  onToggle,
}: {
  caption: string;
  objectives: readonly Objective[];
  isOpen: (objectiveId: string) => boolean;
  onToggle: (objectiveId: string) => void;
}) {
  const { t } = useLingui();
  return (
    <div className="@container/goals min-w-0">
      <table className="w-full table-fixed text-sm">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>
            <th scope="col" className={cn(headClass, "ps-7 text-start pointer-coarse:ps-11")}>
              {t`Objectives and KPIs`}
            </th>
            <th scope="col" className={cn(headClass, "w-[25%] ps-3 text-end", actualCell)}>
              {t`Actual`}
            </th>
            <th scope="col" className={cn(headClass, "w-17 ps-3 text-end", actualCell)}>
              {t`Weight`}
            </th>
            <th scope="col" className={cn(headClass, "w-20", barCell)}>
              <span className="sr-only">{t`Achievement`}</span>
            </th>
            <th scope="col" className={cn(headClass, "w-19 ps-3 text-end")}>
              {t`Achievement`}
            </th>
            <th scope="col" className={cn(headClass, "w-10 pointer-coarse:w-11")}>
              <span className="sr-only">{t`Actions`}</span>
            </th>
          </tr>
        </thead>
        {objectives.map((objective) => (
          <ObjectiveRows
            key={objective.id}
            objective={objective}
            open={isOpen(objective.id)}
            onToggle={() => onToggle(objective.id)}
          />
        ))}
      </table>
    </div>
  );
}
