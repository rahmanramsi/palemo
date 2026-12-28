import { useLingui } from "@lingui/react/macro";
import { useNavigate } from "@tanstack/react-router";
import { ChevronRightIcon, PlusIcon } from "lucide-react";
import type { ReactNode } from "react";

import type { KpiSummary } from "@/api/generated/model/kpiSummary";
import type { Objective } from "@/api/generated/model/objective";
import { Button } from "@/components/ui/button";
import { canAddKpi } from "@/features/objectives/can-add-kpi";
import { ObjectiveLink } from "@/features/objectives/components/objective-cells";
import { isKpiLate } from "@/features/objectives/components/kpi-cells";
import { KpiLink } from "@/shared/display/kpi-link";
import { ProgressBar } from "@/shared/display/progress-bar";
import { LateBadge, nameWithBadgeClass } from "@/shared/display/status-badge";
import { useFormat } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";

const wideCell = "hidden @xl/missions:table-cell";
const narrowOnly = "@xl/missions:hidden";
const rowClass = "h-11 border-t";
const kpiRowClass = "h-11 border-t bg-muted/40";
const touchName =
  "relative pointer-coarse:[&_a]:after:absolute pointer-coarse:[&_a]:after:inset-0 pointer-coarse:[&_a]:after:content-['']";
const kpiIndent = "ps-13.5 pointer-coarse:ps-15.5";

function PercentText({ value, label }: { value: number | null; label: string }) {
  const format = useFormat();
  return (
    <span className="font-numeric text-sm tabular-nums">
      <span className="sr-only">{label} </span>
      {value === null ? "–" : format.percent(value)}
    </span>
  );
}

function NameCell({
  children,
  value,
  late,
}: {
  children: ReactNode;
  value: ReactNode;
  late: boolean;
}) {
  return (
    <div className={cn("grid min-w-0 flex-1 gap-0.5 py-1.5", touchName)}>
      <span className={nameWithBadgeClass}>
        {children}
        {late ? <LateBadge /> : null}
      </span>
      {value ? <span className={cn("flex min-h-6 items-center", narrowOnly)}>{value}</span> : null}
    </div>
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
    <span className="block font-numeric text-xs text-muted-foreground tabular-nums">
      {t`Measured KPIs ${measuredText}`}
    </span>
  );
}

function ObjectiveRows({
  objective,
  open,
  onToggle,
  showActions,
  actions,
  onAddKpi,
}: {
  objective: Objective;
  open: boolean;
  onToggle: () => void;
  showActions: boolean;
  actions: ReactNode;
  onAddKpi: () => void;
}) {
  const { t } = useLingui();
  const { name, kpis } = objective;
  const count = kpis.length;
  const addable = canAddKpi(objective);
  const expandable = count > 0 || addable;
  const kpisId = `objective-${objective.id}-kpis`;
  const achievementLabel = t`Achievement of ${name}`;
  const percent = <PercentText value={objective.achievement} label={t`Achievement`} />;
  return (
    <>
      <tbody>
        <tr
          data-objective-row={objective.id}
          className={cn(rowClass, "transition-colors hover:bg-muted/50")}
        >
          <th scope="row" className="p-0 text-start align-middle font-normal">
            <span className="flex items-center gap-1 ps-1.5">
              {expandable ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="text-muted-foreground aria-expanded:bg-transparent"
                  aria-expanded={open}
                  aria-controls={kpisId}
                  aria-label={t`KPIs of ${name}, ${count}`}
                  onClick={onToggle}
                >
                  <ChevronRightIcon
                    aria-hidden="true"
                    className={cn(
                      "transition-transform motion-reduce:transition-none",
                      open && "rotate-90",
                    )}
                  />
                </Button>
              ) : (
                <span aria-hidden="true" className="size-9 shrink-0 pointer-coarse:size-11" />
              )}
              <NameCell value={percent} late={objective.risk_status === "late"}>
                <ObjectiveLink objective={objective} />
              </NameCell>
            </span>
          </th>
          <td className={cn("px-3 align-middle", wideCell)}>
            <ProgressBar value={objective.achievement} label={achievementLabel} />
            <Coverage objective={objective} />
          </td>
          {showActions ? <td className="p-0 pe-1.5 text-end align-middle">{actions}</td> : null}
        </tr>
      </tbody>
      <tbody id={kpisId} hidden={!open}>
        {open ? (
          <>
            {kpis.map((kpi) => (
              <KpiRow key={kpi.id} kpi={kpi} showActions={showActions} />
            ))}
            {addable ? (
              <tr className={kpiRowClass}>
                <td className="p-0 align-middle">
                  <Button
                    type="button"
                    variant="ghost"
                    className="ms-11 text-muted-foreground pointer-coarse:ms-12.5"
                    aria-label={t`Add KPI to ${name}`}
                    onClick={onAddKpi}
                  >
                    <PlusIcon aria-hidden="true" data-icon="inline-start" />
                    {t`Add KPI`}
                  </Button>
                </td>
                <td className={wideCell} />
                {showActions ? <td className="p-0" /> : null}
              </tr>
            ) : null}
          </>
        ) : null}
      </tbody>
    </>
  );
}

function KpiRow({ kpi, showActions }: { kpi: KpiSummary; showActions: boolean }) {
  const { t } = useLingui();
  const name = kpi.name;
  return (
    <tr data-kpi-row={kpi.id} className={kpiRowClass}>
      <th scope="row" className={cn("p-0 text-start align-middle font-normal", kpiIndent)}>
        <NameCell
          value={
            kpi.monitoring ? null : <PercentText value={kpi.achievement} label={t`Achievement`} />
          }
          late={isKpiLate(kpi)}
        >
          <KpiLink kpiId={kpi.id}>{name}</KpiLink>
        </NameCell>
      </th>
      <td className={cn("px-3 align-middle", wideCell)}>
        {kpi.monitoring ? (
          <span className="sr-only">{t`Not scored`}</span>
        ) : (
          <ProgressBar value={kpi.achievement} label={t`Achievement of ${name}`} />
        )}
      </td>
      {showActions ? <td className="p-0" /> : null}
    </tr>
  );
}

export function ObjectiveTable({
  caption,
  objectives,
  year,
  isOpen,
  onToggle,
  actions,
}: {
  caption: string;
  objectives: readonly Objective[];
  year: number;
  isOpen: (objectiveId: string) => boolean;
  onToggle: (objectiveId: string) => void;
  actions: ((objective: Objective) => ReactNode) | undefined;
}) {
  const { t } = useLingui();
  const navigate = useNavigate();
  const headerClass = "h-0 p-0 text-start";
  return (
    <table className="w-full table-fixed text-sm">
      <caption className="sr-only">{caption}</caption>
      <thead>
        <tr>
          <th scope="col" className={headerClass}>
            <span className="sr-only">{t`Objective`}</span>
          </th>
          <th
            scope="col"
            className={cn(headerClass, "w-32 @3xl/missions:w-48 @6xl/missions:w-[28%]", wideCell)}
          >
            <span className="sr-only">{t`Achievement`}</span>
          </th>
          {actions ? (
            <th scope="col" className={cn(headerClass, "w-10.5 pointer-coarse:w-12.5")}>
              <span className="sr-only">{t`Actions`}</span>
            </th>
          ) : null}
        </tr>
      </thead>
      {objectives.map((objective) => (
        <ObjectiveRows
          key={objective.id}
          objective={objective}
          open={isOpen(objective.id)}
          onToggle={() => onToggle(objective.id)}
          showActions={actions !== undefined}
          actions={actions?.(objective)}
          onAddKpi={() =>
            void navigate({
              to: "/objectives/$objectiveId/kpis/new",
              params: { objectiveId: objective.id },
              state: { divisionListYear: year },
            })
          }
        />
      ))}
    </table>
  );
}
