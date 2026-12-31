import { useLingui } from "@lingui/react/macro";
import { Link, type LinkOptions } from "@tanstack/react-router";
import type { ReactNode } from "react";

import type { DashboardDivision } from "@/api/generated/model/dashboardDivision";
import { useRoleHasArea } from "@/app/shell/use-page-title";
import { Figure, figureListClass, LeadFigure } from "@/features/dashboard/components/figure";
import { KpiMenu } from "@/features/dashboard/components/kpi-menu";
import { LateLine } from "@/features/dashboard/components/late-line";
import { NotMeasured } from "@/features/dashboard/components/not-measured";
import { usePointsText } from "@/features/dashboard/components/score-bar";
import { useFormat } from "@/shared/lib/format";

export function DivisionSummary({
  data,
  divisionId,
  year,
  chosenYear,
  yearEnded,
  footer,
}: {
  data: DashboardDivision | undefined;
  divisionId: string;
  year: number;
  chosenYear: number | undefined;
  yearEnded: boolean;
  footer?: ReactNode;
}) {
  const { t } = useLingui();
  const format = useFormat();
  const pointsText = usePointsText();
  const projectsArea = useRoleHasArea("/projects");
  const percent = (value: number | null) =>
    value === null ? <NotMeasured /> : format.percent(value);
  const lateCount = (count: number) => {
    const late = format.number(count);
    return t`${late} late`;
  };
  const figureLink = (link: LinkOptions, text: ReactNode) => (
    <Link {...link} className={figureLinkClass}>
      {text}
    </Link>
  );
  return (
    <div className="border-b p-4 @3xl/report:border-e @3xl/report:border-b-0">
      <LeadFigure
        label={t`Final score`}
        value={data ? percent(data.score) : undefined}
        note={yearEnded ? null : t`Provisional`}
      />
      <dl className={`mt-3 ${figureListClass}`}>
        <Figure
          label={t`KPI achievement`}
          note={
            data && data.kpis.late > 0 ? (
              <KpiMenu
                divisionId={divisionId}
                year={year}
                filter={{ risk: "late" }}
                count={data.kpis.late}
                heading={t`Late KPIs`}
                label={lateCount(data.kpis.late)}
                late
              />
            ) : null
          }
        >
          {data ? (
            <Link
              to="/division"
              search={{ from: "overview", division: divisionId, year: chosenYear }}
              className={figureLinkClass}
            >
              {percent(data.objective_achievement)}
            </Link>
          ) : undefined}
        </Figure>
        <Figure label={t`Project points`}>
          {data ? pointsText(data.project_points) : undefined}
        </Figure>
      </dl>
      <dl className={`mt-2 ${figureListClass}`}>
        {yearEnded ? (
          <Figure label={t`Projects on time`}>
            {data
              ? `${format.number(data.projects_on_time)} / ${format.number(data.projects_counted)}`
              : undefined}
          </Figure>
        ) : (
          <>
            <Figure
              label={t`Active projects`}
              note={
                data && data.projects.late > 0 ? (
                  <LateLine
                    link={
                      projectsArea
                        ? {
                            to: "/projects",
                            search: {
                              from: "overview",
                              division: divisionId,
                              status: "active",
                              risk: "late",
                            },
                          }
                        : undefined
                    }
                  >
                    {lateCount(data.projects.late)}
                  </LateLine>
                ) : null
              }
            >
              {data
                ? projectsArea
                  ? figureLink(
                      {
                        to: "/projects",
                        search: { from: "overview", division: divisionId, status: "active" },
                      },
                      format.number(data.projects.total),
                    )
                  : format.number(data.projects.total)
                : undefined}
            </Figure>
            <Figure label={t`Overdue tasks`}>
              {data ? (
                <Link
                  to="/overview/overdue-tasks"
                  search={{ division: divisionId }}
                  className={figureLinkClass}
                >
                  {format.number(data.overdue_task_count)}
                </Link>
              ) : undefined}
            </Figure>
          </>
        )}
      </dl>
      {footer}
    </div>
  );
}

const figureLinkClass =
  "inline-flex min-h-6 min-w-6 items-center justify-end rounded-sm underline underline-offset-4 hover:decoration-2 pointer-coarse:min-h-11 pointer-coarse:min-w-11";
