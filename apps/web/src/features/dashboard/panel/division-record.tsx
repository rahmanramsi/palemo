import { useLingui } from "@lingui/react/macro";
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";

import { AchievementByMonth } from "@/features/dashboard/components/achievement-by-month";
import { useThisYear } from "@/features/dashboard/components/dashboard-controls";
import { KpiMenu } from "@/features/dashboard/components/kpi-menu";
import { NotMeasured } from "@/features/dashboard/components/not-measured";
import { ScoreBar, usePointsText } from "@/features/dashboard/components/score-bar";
import { YearObjectives } from "@/features/dashboard/components/year-objectives";
import { PanelError, PanelFact, panelFactsClass } from "@/features/dashboard/panel/panel-parts";
import { useDashboardDivision } from "@/features/dashboard/queries";
import { useDivisionDetail } from "@/features/objectives/queries";
import { PersonLink } from "@/features/people/components/person-link";
import { LoadingStatus, SkeletonBlock, SkeletonText } from "@/shared/async/skeletons";
import { cardClass } from "@/shared/components/card";
import { ClampedText } from "@/shared/display/clamped-text";
import { useFormat } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";
import { ReaderBody, ReaderTitle } from "@/shared/list-reader/reader-parts";
import { useDivisionLookup } from "@/shared/lookups/divisions";

const countLinkClass =
  "relative font-medium underline underline-offset-4 hover:decoration-2 pointer-coarse:after:absolute pointer-coarse:after:-inset-3";

function Value({ children }: { children: ReactNode | undefined }) {
  return children === undefined ? (
    <span className="flex h-5 items-center before:content-['\200b']">
      <SkeletonText width="4rem" className="h-4" />
    </span>
  ) : (
    children
  );
}

export function DivisionRecord({
  divisionId,
  year: chosenYear,
}: {
  divisionId: string;
  year: number | undefined;
}) {
  const { t } = useLingui();
  const format = useFormat();
  const pointsText = usePointsText();
  const thisYear = useThisYear();
  const year = chosenYear ?? thisYear;
  const ended = year < thisYear;
  const query = useDashboardDivision(divisionId, year);
  const detail = useDivisionDetail(divisionId);
  const knownName = useDivisionLookup().data?.byId.get(divisionId)?.name;
  const loaded = query.data?.division.id === divisionId ? query.data : undefined;
  const data = detail.isPending ? undefined : loaded;
  if (query.error && !loaded)
    return (
      <PanelError
        error={query.error}
        errorTitle={t`Division performance couldn’t be loaded`}
        unavailableTitle={t`Division not available`}
        onRetry={() => void query.refetch()}
      />
    );
  const name = loaded?.division.name ?? knownName;
  const late = data ? format.number(data.kpis.late) : "";
  const supervisors = detail.data?.supervisors;
  return (
    <ReaderBody className="grid grid-cols-[minmax(0,1fr)] gap-6">
      {data ? null : <LoadingStatus />}
      <header className="grid min-w-0 gap-1">
        <p className="text-sm text-muted-foreground tabular-nums">
          {t`Division`} · {year}
        </p>
        {name === undefined ? (
          <SkeletonBlock className="h-7.5 w-3/4 rounded-md" />
        ) : (
          <ReaderTitle dir="auto">{name}</ReaderTitle>
        )}
        <div className="mt-2 grid gap-2">
          <div className="flex min-h-10 flex-wrap items-baseline gap-x-2.5">
            {data ? (
              <span className="font-numeric text-[2.125rem] leading-10 font-semibold tracking-tight tabular-nums">
                {data.score === null ? <NotMeasured /> : format.percent(data.score)}
              </span>
            ) : (
              <span className="flex h-10 items-center text-[2.125rem] leading-10 before:content-['\200b']">
                <SkeletonText width="6rem" className="h-9" />
              </span>
            )}
            <span className="text-sm text-muted-foreground">{t`Final score`}</span>
          </div>
          <div className="min-h-2">{data ? <ScoreBar row={data} /> : null}</div>
        </div>
      </header>
      <dl className={panelFactsClass}>
        <PanelFact label={t`Vision`}>
          <Value>
            {detail.isError ? (
              "–"
            ) : detail.data === undefined ? undefined : detail.data.vision ? (
              <ClampedText lines={4}>{detail.data.vision}</ClampedText>
            ) : (
              "–"
            )}
          </Value>
        </PanelFact>
        {detail.isPending ? null : (
          <>
            {" "}
            <PanelFact label={t`KPI achievement`}>
              <Value>
                {data ? (
                  <span className="flex flex-wrap items-baseline gap-x-3">
                    {data.objective_achievement === null ? (
                      <NotMeasured />
                    ) : (
                      format.percent(data.objective_achievement)
                    )}
                    {data.kpis.late > 0 ? (
                      <KpiMenu
                        divisionId={divisionId}
                        year={year}
                        filter={{ risk: "late" }}
                        count={data.kpis.late}
                        heading={t`Late KPIs`}
                        label={t`${late} late`}
                        late
                      />
                    ) : null}
                  </span>
                ) : undefined}
              </Value>
            </PanelFact>
            <PanelFact label={t`Project points`}>
              <Value>{data ? pointsText(data.project_points) : undefined}</Value>
            </PanelFact>
            {ended ? null : (
              <PanelFact label={t`Overdue tasks`}>
                <Value>
                  {data ? (
                    data.overdue_task_count > 0 ? (
                      <Link
                        to="/overview/overdue-tasks"
                        search={{ division: divisionId }}
                        className={countLinkClass}
                      >
                        {format.number(data.overdue_task_count)}
                      </Link>
                    ) : (
                      format.number(0)
                    )
                  ) : undefined}
                </Value>
              </PanelFact>
            )}
            <PanelFact label={t`Supervisor`}>
              <Value>
                {detail.isError ? (
                  "–"
                ) : supervisors === undefined ? undefined : supervisors.length === 0 ? (
                  t`No supervisor`
                ) : (
                  <ul className="grid gap-1">
                    {supervisors.map((person) => (
                      <li key={person.id}>
                        <PersonLink person={{ id: person.id, divisionId }}>
                          {person.name}
                        </PersonLink>
                      </li>
                    ))}
                  </ul>
                )}
              </Value>
            </PanelFact>
          </>
        )}
      </dl>
      {detail.isPending ? null : (
        <>
          {" "}
          <div className={cn(cardClass, query.isPlaceholderData && "opacity-60")}>
            <AchievementByMonth data={data} yearEnded={ended} />
          </div>
          <YearObjectives data={data} yearEnded={ended} />
        </>
      )}
    </ReaderBody>
  );
}
