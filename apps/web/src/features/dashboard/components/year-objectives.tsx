import { useLingui } from "@lingui/react/macro";
import { Link } from "@tanstack/react-router";
import { ChevronRightIcon } from "lucide-react";
import { useState } from "react";

import type { DashboardDivision } from "@/api/generated/model/dashboardDivision";
import type { DashboardYearObjective } from "@/api/generated/model/dashboardYearObjective";
import { Button } from "@/components/ui/button";
import { RecordKpiLink } from "@/features/dashboard/components/record-kpi-link";
import { SectionHeading } from "@/features/dashboard/components/section-heading";
import { SkeletonText } from "@/shared/async/skeletons";
import { cardClass } from "@/shared/components/card";
import { ProgressBar } from "@/shared/display/progress-bar";
import { cn } from "@/shared/lib/utils";

const rowClass =
  "grid min-h-13 grid-cols-[2.25rem_minmax(0,1fr)] items-center gap-x-1 gap-y-1 py-2 ps-1.5 pe-4 sm:grid-cols-[2.25rem_minmax(0,1fr)_minmax(10rem,24%)] pointer-coarse:grid-cols-[2.75rem_minmax(0,1fr)] sm:pointer-coarse:grid-cols-[2.75rem_minmax(0,1fr)_minmax(10rem,24%)]";
const barClass = "col-start-2 sm:col-start-3";

export function YearObjectives({
  data,
  yearEnded,
}: {
  data: DashboardDivision | undefined;
  yearEnded: boolean;
}) {
  const { t } = useLingui();
  const [toggled, setToggled] = useState<ReadonlySet<string>>(new Set());
  const objectives = data?.year_objectives;
  const toggle = (id: string) =>
    setToggled((before) => {
      const next = new Set(before);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  return (
    <section aria-labelledby="year-objectives" className="grid min-w-0 content-start gap-3">
      <SectionHeading
        id="year-objectives"
        title={t`Objectives and KPIs`}
        more={
          yearEnded ? null : (
            <span aria-hidden="true" className="flex items-center gap-2">
              <span className="h-3.5 w-0.5 rounded-full bg-foreground" />
              {t`Expected`}
            </span>
          )
        }
      />
      {objectives?.length === 0 ? (
        <p className={cn(cardClass, "px-4 py-3 text-sm text-muted-foreground")}>
          {t`No objectives in this year`}
        </p>
      ) : (
        <ul className={cn(cardClass, "divide-y")}>
          {objectives
            ? objectives.map((o) => (
                <ObjectiveRow
                  key={o.id}
                  objective={o}
                  open={toggled.has(o.id) !== yearEnded}
                  onToggle={() => toggle(o.id)}
                  showExpected={!yearEnded}
                />
              ))
            : [0, 1, 2].map((i) => (
                <li key={i} aria-hidden="true" className={rowClass}>
                  <SkeletonText width="60%" className="col-start-2 h-4" />
                </li>
              ))}
        </ul>
      )}
    </section>
  );
}

function ObjectiveRow({
  objective,
  open,
  onToggle,
  showExpected,
}: {
  objective: DashboardYearObjective;
  open: boolean;
  onToggle: () => void;
  showExpected: boolean;
}) {
  const { t } = useLingui();
  const { name, kpis } = objective;
  const count = kpis.length;
  const kpisId = `year-objective-${objective.id}`;
  const expected = (value: number | null) => (showExpected ? value : null);
  return (
    <li>
      <div className={rowClass}>
        {count > 0 ? (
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
          <span aria-hidden="true" />
        )}
        <Link
          to="/objectives/$objectiveId"
          params={{ objectiveId: objective.id }}
          search={{ from: "overview" }}
          className="min-w-0 font-medium [overflow-wrap:anywhere] underline-offset-4 hover:underline focus-visible:underline relative pointer-coarse:after:absolute pointer-coarse:after:-inset-x-1 pointer-coarse:after:-inset-y-3"
        >
          {name}
        </Link>
        <ProgressBar
          className={barClass}
          value={objective.achievement}
          expected={expected(objective.expected)}
          label={t`Achievement of ${name}`}
        />
      </div>
      {count > 0 ? (
        <ul id={kpisId} hidden={!open} className="border-t bg-muted/30 py-1">
          {kpis.map((k) => (
            <li key={k.id} className={cn(rowClass, "min-h-11 py-1.5 text-sm")}>
              <RecordKpiLink kpiId={k.id} className="col-start-2">
                {k.name}
              </RecordKpiLink>
              {k.monitoring ? (
                <span className={cn(barClass, "text-muted-foreground")}>{t`Monitoring only`}</span>
              ) : (
                <ProgressBar
                  className={barClass}
                  value={k.achievement}
                  expected={expected(k.expected)}
                  label={t`Achievement of ${k.name}`}
                />
              )}
            </li>
          ))}
        </ul>
      ) : null}
    </li>
  );
}
