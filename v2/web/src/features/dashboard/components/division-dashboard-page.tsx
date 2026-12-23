import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import { useQueryClient } from "@tanstack/react-query";
import { getRouteApi, Link, type LinkOptions } from "@tanstack/react-router";
import { UsersIcon } from "lucide-react";
import type { ReactNode } from "react";

import { ActiveDivisionLink } from "@/app/active-division";
import type { Risk } from "@/api/generated/model/risk";
import type { RiskCounts } from "@/api/generated/model/riskCounts";

import { buttonVariants } from "@/components/ui/button";
import {
  AsOfLine,
  DashboardError,
  useThisYear,
  YearSelect,
} from "@/features/dashboard/components/dashboard-controls";
import { DivisionTopLists } from "@/features/dashboard/components/division-top-lists";
import { ReadingGuide } from "@/features/objectives/components/reading-guide";
import { RiskLine } from "@/features/dashboard/components/risk-counts";
import { NotMeasured, StatTile } from "@/features/dashboard/components/stat-tile";
import {
  prefetchOverview,
  prefetchWorkload,
  useDashboardDivision,
} from "@/features/dashboard/queries";
import { LoadingStatus, skeletonPulseClass } from "@/shared/async/skeletons";
import { PAGE_HEADING_ID, PageHeader } from "@/shared/components/page";
import { PageTitleRow } from "@/shared/components/page-header-lead";
import { DetailBreadcrumb } from "@/shared/detail/detail-page";
import { useRoleHasArea } from "@/app/shell/use-page-title";
import { useListSearch } from "@/shared/data-table/use-list-search";
import { useFormat } from "@/shared/lib/format";
import { useDivisionLookup } from "@/shared/lookups/divisions";
import { useRecordPageDocumentTitle } from "@/shared/detail/detail-nav";

const fallbackTitle = msg`Division performance`;
const routeApi = getRouteApi("/_app/overview/");
const headingClass =
  "w-fit max-w-full text-[clamp(1.75rem,3vw,2.25rem)] font-bold tracking-[-0.02em] [overflow-wrap:anywhere]";

export function DashboardDivisionPage({ divisionId }: { divisionId: string }) {
  const { t } = useLingui();
  const format = useFormat();
  const search = routeApi.useSearch();
  const list = useListSearch();
  const queryClient = useQueryClient();
  const prefetchAll = () => prefetchOverview(queryClient, { year: search.year });
  const prefetchLoad = () => prefetchWorkload(queryClient, { division_id: divisionId });
  const thisYear = useThisYear();
  const year = search.year ?? thisYear;
  const query = useDashboardDivision(divisionId, year);
  const data = query.data?.division.id === divisionId ? query.data : undefined;
  const busy = query.isPlaceholderData;
  const projectsArea = useRoleHasArea("/projects");
  const knownName = useDivisionLookup().data?.byId.get(divisionId)?.name;
  const heading = data?.division.name ?? knownName;
  useRecordPageDocumentTitle(heading, t`Performance`);

  if (query.error && !data)
    return (
      <DashboardError
        error={query.error}
        onRetry={() => void query.refetch()}
        title={t`Division performance couldn’t be loaded`}
        header={
          <>
            <PageHeader title={fallbackTitle} />
            <div className="mb-6 sm:w-32">
              <YearSelect year={year} onChange={(y) => list.setFilters({ year: y })} />
            </div>
          </>
        }
      />
    );

  const percent = (value: number | null | undefined) =>
    value === undefined ? undefined : value === null ? <NotMeasured /> : format.percent(value);

  return (
    <>
      <header className="mb-6 grid gap-2 md:mb-8">
        <div onMouseEnter={prefetchAll} onFocus={prefetchAll} className="min-w-0">
          <DetailBreadcrumb
            crumbs={[
              { label: t`Performance`, link: { to: "/overview", search: { year: search.year } } },
            ]}
            current={heading !== undefined ? t`${heading} performance` : ""}
          />
        </div>
        <PageTitleRow>
          <h1
            id={PAGE_HEADING_ID}
            tabIndex={-1}
            className={`${headingClass} line-clamp-2`}
            title={heading !== undefined ? t`${heading} performance` : undefined}
          >
            {heading !== undefined ? (
              t`${heading} performance`
            ) : (
              <span
                aria-hidden="true"
                className={`inline-block h-[1lh] w-56 max-w-full rounded-lg bg-muted align-top ${skeletonPulseClass} animate-pulse`}
              />
            )}
          </h1>
          <Link
            to="/workload"
            search={{ division_id: divisionId }}
            onMouseEnter={prefetchLoad}
            onFocus={prefetchLoad}
            className={buttonVariants({
              variant: "outline",
              className: "ms-auto shrink-0 pointer-coarse:h-11",
            })}
          >
            <UsersIcon aria-hidden="true" data-icon="inline-start" />
            {t`Weekly workload`}
          </Link>
        </PageTitleRow>
        {data ? null : <LoadingStatus />}
      </header>
      <div className="grid gap-6">
        <div className="grid gap-3 sm:grid-cols-[8rem_minmax(0,1fr)] sm:items-end">
          <YearSelect year={year} onChange={(y) => list.setFilters({ year: y })} />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <AsOfLine data={data} />
            <ReadingGuide
              topics={[
                "division-achievement",
                "kpi-actuals",
                "risk",
                "project-risk",
                "time-elapsed",
              ]}
              year={year}
              elapsedPercent={data?.year_elapsed_percent}
            />
          </div>
        </div>
        <div
          aria-busy={busy || undefined}
          className="grid gap-3 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-5"
        >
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
          <StatTile
            label={t`KPIs needing actuals`}
            value={
              data ? (
                <TileLink
                  divisionId={divisionId}
                  link={{
                    to: "/division/kpis",
                    search: {
                      from: "overview",
                      year: search.year,
                      needs_checkin: true,
                    },
                  }}
                >
                  {format.number(data.kpis_needing_checkin)}
                </TileLink>
              ) : undefined
            }
            busy={busy}
          />
          <StatTile
            label={t`Objective achievement`}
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
                <AttentionNote
                  divisionId={divisionId}
                  counts={data.objectives}
                  link={(risk) => ({
                    to: "/division",
                    search: { from: "overview", year: search.year, risk },
                  })}
                />
              ) : null
            }
            busy={busy}
          />
          <StatTile
            label={t`KPI achievement`}
            value={
              data ? (
                <TileLink
                  divisionId={divisionId}
                  link={{
                    to: "/division/kpis",
                    search: { from: "overview", year: search.year },
                  }}
                >
                  {percent(data.kpi_achievement)}
                </TileLink>
              ) : undefined
            }
            note={
              data ? (
                <AttentionNote
                  divisionId={divisionId}
                  counts={data.kpis}
                  link={(risk) => ({
                    to: "/division/kpis",
                    search: { from: "overview", year: search.year, risk },
                  })}
                />
              ) : null
            }
            busy={busy}
          />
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
                <AttentionNote
                  divisionId={divisionId}
                  counts={data.projects}
                  link={
                    projectsArea
                      ? (risk) => ({
                          to: "/projects",
                          search: {
                            from: "overview",
                            status: "active",
                            risk,
                          },
                        })
                      : undefined
                  }
                />
              ) : null
            }
            busy={busy}
          />
        </div>
        <DivisionTopLists query={query} data={data} />
      </div>
    </>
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

function AttentionNote({
  counts,
  link,
  divisionId,
}: {
  counts: RiskCounts;
  link?: ((risk: Risk) => LinkOptions) | undefined;
  divisionId: string;
}) {
  const { t } = useLingui();
  const format = useFormat();
  const late = format.number(counts.late);
  const atRisk = format.number(counts.at_risk);
  if (counts.late === 0 && counts.at_risk === 0) return null;
  return (
    <span className="flex flex-wrap gap-x-3 text-sm">
      {counts.late > 0 ? (
        <RiskLine status="late" link={link?.("late")} divisionId={divisionId}>
          {t`${late} late`}
        </RiskLine>
      ) : null}
      {counts.at_risk > 0 ? (
        <RiskLine status="at_risk" link={link?.("at_risk")} divisionId={divisionId}>
          {t`${atRisk} at risk`}
        </RiskLine>
      ) : null}
    </span>
  );
}
