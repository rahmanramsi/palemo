import { Plural, Trans, useLingui } from "@lingui/react/macro";
import { Link } from "@tanstack/react-router";
import { AlertTriangleIcon, ClockIcon } from "lucide-react";
import type { ReactNode } from "react";

import type { Objective } from "@/api/generated/model/objective";
import { ProgressBar } from "@/shared/display/progress-bar";
import { RiskStatusBadge, StatusBadge } from "@/shared/display/status-badge";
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
  // Separate counts per `risk_status` (W-35); unmeasured KPIs are never at risk.
  const atRisk = objective.kpis.filter((k) => k.risk_status === "at_risk").length;
  const late = objective.kpis.filter((k) => k.risk_status === "late").length;
  return (
    // Risk counts as the risk badges' icon + color + word (W-35, F-r5-025), not colored text.
    <span className="font-numeric inline-flex flex-wrap items-center gap-1.5 tabular-nums">
      <Plural value={count} one="# KPI" other="# KPIs" />
      {late > 0 ? (
        <StatusBadge tone="late" icon={ClockIcon}>
          <Plural value={late} one="# late" other="# late" />
        </StatusBadge>
      ) : null}
      {atRisk > 0 ? (
        <StatusBadge tone="at_risk" icon={AlertTriangleIcon}>
          <Plural value={atRisk} one="# at risk" other="# at risk" />
        </StatusBadge>
      ) : null}
    </span>
  );
}

/** Objective risk from `risk_status` ("Not measured yet" for `not_measured`, W-35). */
export function ObjectiveRisk({ objective }: { objective: Objective }) {
  return <RiskStatusBadge status={objective.risk_status} />;
}

/**
 * "Measured n of m KPIs (weight x%)": one message for objective rows and objective detail (API
 * counts `measured_kpi_count`, `scored_kpi_count`; `weight` = formatted `measured_weight`).
 */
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

/**
 * Objective achievement (an aggregate: capped KPIs, API value as-is). When only part of the
 * scored KPIs is measured, the coverage line "Measured n of m KPIs (weight x%)" follows (API
 * counts, contract-web.md §E).
 */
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
