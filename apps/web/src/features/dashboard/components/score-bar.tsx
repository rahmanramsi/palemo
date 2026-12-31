import { useLingui } from "@lingui/react/macro";

import type { DashboardDivisionSummary } from "@/api/generated/model/dashboardDivisionSummary";
import { HUNDRED_PERCENT_MARK, scoreBarShares } from "@/features/dashboard/division-score";
import { useFormat } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";

const kpiColor = "bg-mark";
const projectsColor = "bg-mark/45";

export function usePointsText() {
  const format = useFormat();
  return (points: number) => `+${format.number(points, { maximumFractionDigits: 1 })}`;
}

export function ScoreBar({
  row,
  className,
}: {
  row: Pick<DashboardDivisionSummary, "score" | "objective_achievement" | "project_points">;
  className?: string;
}) {
  const { t } = useLingui();
  const format = useFormat();
  const pointsText = usePointsText();
  const { score, objective_achievement: achievement } = row;
  if (score === null || achievement === null) return null;
  const { kpi, projects } = scoreBarShares(achievement, score);
  const total = format.percent(score);
  const kpiText = format.percent(achievement);
  const points = pointsText(row.project_points);
  return (
    <div
      role="img"
      aria-label={t`Final score ${total}: KPI achievement ${kpiText}, project points ${points}`}
      className={cn("pointer-events-none relative h-2", className)}
    >
      <div className="flex h-full overflow-hidden rounded-full bg-muted forced-colors:border">
        <span
          className={cn(kpiColor, "forced-colors:bg-[CanvasText]")}
          style={{ width: `${kpi}%` }}
        />
        <span
          className={cn(projectsColor, "forced-colors:bg-[Highlight]")}
          style={{ width: `${projects}%` }}
        />
      </div>
      <span
        className="absolute -inset-y-1 w-px bg-muted-foreground"
        style={{ insetInlineStart: `${HUNDRED_PERCENT_MARK}%` }}
      />
    </div>
  );
}

export function ScoreLegend() {
  const { t } = useLingui();
  const format = useFormat();
  return (
    <ul
      aria-hidden="true"
      className="flex flex-wrap gap-x-5 gap-y-1 text-[0.8125rem] text-muted-foreground"
    >
      <li className="flex items-center gap-2">
        <span className={cn("size-2.5 rounded-[3px]", kpiColor)} />
        {t`KPI achievement`}
      </li>
      <li className="flex items-center gap-2">
        <span className={cn("size-2.5 rounded-[3px]", projectsColor)} />
        {t`Project points`}
      </li>
      <li className="flex items-center gap-2">
        <span className="h-3.5 w-px bg-muted-foreground" />
        {format.percent(100)}
      </li>
    </ul>
  );
}
