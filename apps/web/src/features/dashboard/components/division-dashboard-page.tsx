import { useLingui } from "@lingui/react/macro";
import { useQueryClient } from "@tanstack/react-query";
import { getRouteApi, Link, useNavigate, type LinkOptions } from "@tanstack/react-router";
import { UsersIcon } from "lucide-react";
import type { ReactNode } from "react";

import { Forbidden } from "@/app/access-pages";
import { ActiveDivisionLink } from "@/app/active-division";
import type { RiskCounts } from "@/api/generated/model/riskCounts";

import { buttonVariants } from "@/components/ui/button";
import {
  AsOfLine,
  DashboardError,
  isPageForbidden,
  useThisYear,
} from "@/features/dashboard/components/dashboard-controls";
import { DivisionTopLists } from "@/features/dashboard/components/division-top-lists";
import { ReadingGuide } from "@/features/objectives/components/reading-guide";
import { AchievementByMonth } from "@/features/dashboard/components/achievement-by-month";
import { YearObjectives } from "@/features/dashboard/components/year-objectives";
import { YearProjects } from "@/features/dashboard/components/year-projects";
import { useDivisionPeopleScores } from "@/features/scores/queries";
import { PeopleScores } from "@/features/scores/components/people-scores";
import { cn } from "@/shared/lib/utils";
import { OverviewFrame } from "@/features/dashboard/components/overview-frame";
import { LateLine } from "@/features/dashboard/components/late-line";
import { NotMeasured, StatTile } from "@/features/dashboard/components/stat-tile";
import { prefetchWorkload, useDashboardDivision } from "@/features/dashboard/queries";
import { LoadingStatus, SkeletonText } from "@/shared/async/skeletons";
import { useRoleHasArea } from "@/app/shell/use-page-title";
import type { DetailCrumb } from "@/shared/detail/detail-page";
import { DetailOverflowMenu } from "@/shared/detail/detail-actions";
import { useFormat } from "@/shared/lib/format";
import { todayInZone } from "@/shared/lib/org-date";
import { useDivisionLookup } from "@/shared/lookups/divisions";
import { useRecordPageDocumentTitle } from "@/shared/detail/detail-nav";

const routeApi = getRouteApi("/_app/overview/");

export function DashboardDivisionPage({ divisionId }: { divisionId: string }) {
  const { t } = useLingui();
  const format = useFormat();
  const search = routeApi.useSearch();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const prefetchLoad = () => prefetchWorkload(queryClient, { division_id: divisionId });
  const thisYear = useThisYear();
  const year = search.year ?? thisYear;
  const yearEnded = year < thisYear;
  const query = useDashboardDivision(divisionId, year);
  useDivisionPeopleScores(divisionId, year);
  const data = query.data?.division.id === divisionId ? query.data : undefined;
  const busy = query.isPlaceholderData;
  const projectsArea = useRoleHasArea("/projects");
  const knownName = useDivisionLookup().data?.byId.get(divisionId)?.name;
  const heading = data?.division.name ?? knownName;
  useRecordPageDocumentTitle(heading, t`Performance`);

  const crumbs: DetailCrumb[] = [
    { label: t`Performance`, link: { to: "/overview", search: { year: search.year } } },
  ];

  if (isPageForbidden(query.error, data !== undefined)) return <Forbidden embedded />;
  if (query.error && !data)
    return (
      <OverviewFrame year={year} title={t`Division performance`} crumbs={crumbs}>
        <DashboardError
          error={query.error}
          onRetry={() => void query.refetch()}
          title={t`Division performance couldn’t be loaded`}
        />
      </OverviewFrame>
    );

  const percent = (value: number | null | undefined) =>
    value === undefined ? undefined : value === null ? <NotMeasured /> : format.percent(value);

  const title = heading !== undefined ? t`${heading} performance` : t`Division performance`;
  const outdated = data && data.as_of !== todayInZone(format.timeZone);

  return (
    <OverviewFrame
      year={year}
      title={title}
      heading={
        heading !== undefined ? (
          title
        ) : (
          <>
            <span className="sr-only">{title}</span>
            <SkeletonText width="9rem" className="h-5" />
          </>
        )
      }
      crumbs={crumbs}
      guide={
        <ReadingGuide
          topics={[
            "division-score",
            ...(yearEnded ? (["late"] as const) : (["expected", "late-projects"] as const)),
            "kpi-actuals",
            "personal-score",
          ]}
        />
      }
      actions={
        yearEnded ? null : (
          <>
            <Link
              to="/workload"
              search={{ division_id: divisionId }}
              onMouseEnter={prefetchLoad}
              onFocus={prefetchLoad}
              className={buttonVariants({
                variant: "outline",
                className: "max-sm:hidden pointer-coarse:h-11",
              })}
            >
              <UsersIcon aria-hidden="true" data-icon="inline-start" />
              {t`Weekly workload`}
            </Link>
            <div className="sm:hidden">
              <DetailOverflowMenu
                variant="ghost"
                actions={[
                  {
                    id: "workload",
                    label: t`Weekly workload`,
                    icon: UsersIcon,
                    onSelect: () =>
                      void navigate({ to: "/workload", search: { division_id: divisionId } }),
                  },
                ]}
              />
            </div>
          </>
        )
      }
    >
      {data ? null : <LoadingStatus />}
      <div className="grid gap-6">
        {outdated ? <AsOfLine data={data} /> : null}
        <div
          aria-busy={busy || undefined}
          className={cn(
            "grid gap-3 sm:grid-cols-2",
            yearEnded ? "xl:grid-cols-3" : "xl:grid-cols-4",
          )}
        >
          <StatTile
            label={t`Final score`}
            value={data ? percent(data.score) : undefined}
            note={data && !yearEnded ? t`Provisional` : null}
            busy={busy}
          />
          <StatTile
            label={t`KPI achievement`}
            value={
              data ? (
                <TileLink
                  divisionId={divisionId}
                  link={{
                    to: "/division",
                    search: { from: "overview", year: search.year },
                  }}
                >
                  {percent(data.objective_achievement)}
                </TileLink>
              ) : undefined
            }
            note={
              data ? (
                <LateNote
                  divisionId={divisionId}
                  counts={data.kpis}
                  link={{
                    to: "/division/kpis",
                    search: { from: "overview", year: search.year, risk: "late" },
                  }}
                />
              ) : null
            }
            busy={busy}
          />
          {yearEnded ? (
            <StatTile
              label={t`Projects on time`}
              value={
                data
                  ? `${format.number(data.projects_on_time)} / ${format.number(data.projects_counted)}`
                  : undefined
              }
              note={null}
              busy={busy}
            />
          ) : (
            <>
              <StatTile
                label={t`Active projects`}
                value={
                  data ? (
                    projectsArea ? (
                      <TileLink
                        divisionId={divisionId}
                        link={{
                          to: "/projects",
                          search: { from: "overview", status: "active" },
                        }}
                      >
                        {format.number(data.projects.total)}
                      </TileLink>
                    ) : (
                      format.number(data.projects.total)
                    )
                  ) : undefined
                }
                note={
                  data ? (
                    <LateNote
                      divisionId={divisionId}
                      counts={data.projects}
                      link={
                        projectsArea
                          ? {
                              to: "/projects",
                              search: { from: "overview", status: "active", risk: "late" },
                            }
                          : undefined
                      }
                    />
                  ) : null
                }
                busy={busy}
              />
              <StatTile
                label={t`Overdue tasks`}
                value={
                  data ? (
                    <TileLink
                      divisionId={divisionId}
                      link={{ to: "/overview/overdue-tasks", search: {} }}
                    >
                      {format.number(data.overdue_task_count)}
                    </TileLink>
                  ) : undefined
                }
                busy={busy}
              />
            </>
          )}
        </div>
        <AchievementByMonth data={data} yearEnded={yearEnded} />
        <YearObjectives data={data} yearEnded={yearEnded} />
        {data ? (
          <>
            {yearEnded ? (
              <YearProjects query={query} data={data} />
            ) : (
              <DivisionTopLists query={query} data={data} />
            )}
            <PeopleScores divisionId={divisionId} year={year} yearEnded={yearEnded} />
          </>
        ) : null}
      </div>
    </OverviewFrame>
  );
}

function TileLink({
  link,
  divisionId,
  children,
}: {
  link: LinkOptions;
  divisionId: string;
  children: ReactNode;
}) {
  return (
    <ActiveDivisionLink
      {...link}
      divisionId={divisionId}
      className="rounded-sm underline underline-offset-4 hover:decoration-2"
    >
      {children}
    </ActiveDivisionLink>
  );
}

function LateNote({
  counts,
  link,
  divisionId,
}: {
  counts: RiskCounts;
  link: LinkOptions | undefined;
  divisionId: string;
}) {
  const { t } = useLingui();
  const format = useFormat();
  const late = format.number(counts.late);
  if (counts.late === 0) return null;
  return (
    <span className="flex text-sm">
      <LateLine link={link} divisionId={divisionId}>
        {t`${late} late`}
      </LateLine>
    </span>
  );
}
