import { useLingui as useLinguiRuntime } from "@lingui/react";
import { Plural, Trans, useLingui } from "@lingui/react/macro";
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";

import type { Objective } from "@/api/generated/model/objective";
import { ProgressBar } from "@/shared/display/progress-bar";
import { riskStatusLabels, RiskStatusBadge } from "@/shared/display/status-badge";
import { useFormat } from "@/shared/lib/format";

export function ObjectiveLink({
  objective,
  from,
}: {
  objective: Objective;
  from?: "overview" | undefined;
}) {
  return (
    <Link
      to="/objectives/$objectiveId"
      params={{ objectiveId: objective.id }}
      search={from ? { from } : {}}
      className="font-medium [overflow-wrap:anywhere] underline-offset-4 hover:underline focus-visible:underline"
    >
      {objective.name}
    </Link>
  );
}

export function KpiCount({ objective }: { objective: Objective }) {
  const count = objective.kpis.length;
  return (
    <span className="font-numeric tabular-nums">
      <Plural value={count} one="# KPI" other="# KPIs" />
    </span>
  );
}

export function KpiCountNumber({ objective }: { objective: Objective }) {
  const format = useFormat();
  return <span className="font-numeric tabular-nums">{format.number(objective.kpis.length)}</span>;
}

export function ObjectiveRisk({ objective }: { objective: Objective }) {
  const { i18n } = useLinguiRuntime();
  const status = objective.risk_status;
  if (status === "late" || status === "at_risk") return <RiskStatusBadge status={status} />;
  return <span className="text-sm text-muted-foreground">{i18n._(riskStatusLabels[status])}</span>;
}

export function CoverageText({
  measured,
  scored,
  weight,
}: {
  measured: number;
  scored: number;
  weight: string;
}) {
  return (
    <Trans>
      Measured {measured} of <Plural value={scored} one="# KPI" other="# KPIs" /> (weight {weight})
    </Trans>
  );
}

export function Achievement({ objective }: { objective: Objective }) {
  const { t } = useLingui();
  const format = useFormat();
  const name = objective.name;
  const measured = objective.measured_kpi_count;
  const scored = objective.scored_kpi_count;
  const weight = format.percent(objective.measured_weight);
  const bar = (
    <ProgressBar
      value={objective.achievement}
      label={t`Achievement of ${name}`}
      className="min-w-32"
    />
  );
  if (scored === 0 || measured >= scored) return bar;
  return (
    <span className="grid gap-0.5">
      {bar}
      <span className="font-numeric text-xs text-muted-foreground tabular-nums">
        <CoverageText measured={measured} scored={scored} weight={weight} />
      </span>
    </span>
  );
}

export function ObjectiveCard({
  objective,
  from,
  actions,
  divisionName,
}: {
  objective: Objective;
  from?: "overview" | undefined;
  actions?: ReactNode;
  divisionName?: string | undefined;
}) {
  return (
    <div className="grid grid-cols-1 gap-2 rounded-xl border bg-card p-3">
      <div className="flex items-start justify-between gap-2">
        <div className="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)] gap-1">
          <ObjectiveLink objective={objective} from={from} />
          {divisionName ? (
            <span className="text-xs [overflow-wrap:anywhere] text-muted-foreground">
              {divisionName}
            </span>
          ) : null}
        </div>
        {actions}
      </div>
      <Achievement objective={objective} />
      <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
        <ObjectiveRisk objective={objective} />
        <KpiCount objective={objective} />
      </div>
    </div>
  );
}
