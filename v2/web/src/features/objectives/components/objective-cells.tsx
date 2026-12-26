import { useLingui as useLinguiRuntime } from "@lingui/react";
import { Plural, Trans, useLingui } from "@lingui/react/macro";
import { Link } from "@tanstack/react-router";

import type { Objective } from "@/api/generated/model/objective";
import { ProgressBar } from "@/shared/display/progress-bar";
import { riskStatusLabels, RiskStatusBadge } from "@/shared/display/status-badge";
import { useFormat } from "@/shared/lib/format";

export function ObjectiveLink({ objective }: { objective: Objective }) {
  return (
    <Link
      to="/objectives/$objectiveId"
      params={{ objectiveId: objective.id }}
      className="font-medium [overflow-wrap:anywhere] underline-offset-4 hover:underline focus-visible:underline"
    >
      {objective.name}
    </Link>
  );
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
