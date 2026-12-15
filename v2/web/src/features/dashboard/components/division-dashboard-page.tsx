import { msg } from "@lingui/core/macro";
import { Plural, useLingui } from "@lingui/react/macro";
import { useQueryClient } from "@tanstack/react-query";
import { getRouteApi, Link } from "@tanstack/react-router";
import { ClockIcon, UsersIcon } from "lucide-react";

import { buttonVariants } from "@/components/ui/button";
import {
  AsOfLine,
  DashboardError,
  useThisYear,
  YearSelect,
} from "@/features/dashboard/components/dashboard-controls";
import { DivisionTopLists } from "@/features/dashboard/components/division-top-lists";
import { ReadingGuide } from "@/features/objectives/components/reading-guide";
import { RiskTile } from "@/features/dashboard/components/risk-counts";
import { NotMeasured, StatTile } from "@/features/dashboard/components/stat-tile";
import {
  prefetchOverview,
  prefetchWorkload,
  useDashboardDivision,
} from "@/features/dashboard/queries";
import { KPI_ACHIEVEMENT_CAP } from "@/shared/display/capped-achievement-help";
import { StatusBadge } from "@/shared/display/status-badge";
import { LoadingStatus, skeletonPulseClass } from "@/shared/async/skeletons";
import { PAGE_HEADING_ID, PageHeader } from "@/shared/components/page";
import { DetailBreadcrumb } from "@/shared/detail/detail-page";
import { useRoleHasArea } from "@/app/shell/use-page-title";
import { useListSearch } from "@/shared/data-table/use-list-search";
import { useFormat } from "@/shared/lib/format";
import { useDivisionLookup } from "@/shared/lookups/divisions";
import { useRecordPageDocumentTitle } from "@/shared/detail/detail-nav";

const fallbackTitle = msg`Division overview`;
const routeApi = getRouteApi("/_app/overview/");
const headingClass =
  "w-fit max-w-full text-[clamp(1.75rem,3vw,2.25rem)] font-bold tracking-[-0.02em] [overflow-wrap:anywhere] scroll-mt-(--shell-header-h)";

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
  useRecordPageDocumentTitle(heading, t`Overview`);

  if (query.error && !data)
    return (
      <DashboardError
        error={query.error}
        onRetry={() => void query.refetch()}
        title={t`Division overview couldn’t be loaded`}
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

  const cap = KPI_ACHIEVEMENT_CAP;
  const percent = (value: number | null | undefined) =>
    value === undefined ? undefined : value === null ? <NotMeasured /> : format.percent(value);

  return (
    <>
      <header className="mb-6 grid gap-2 md:mb-8">
        <div onMouseEnter={prefetchAll} onFocus={prefetchAll} className="min-w-0">
          <DetailBreadcrumb
            crumbs={[
              { label: t`Overview`, link: { to: "/overview", search: { year: search.year } } },
            ]}
            current={heading !== undefined ? t`${heading} overview` : ""}
          />
        </div>
        <h1
          id={PAGE_HEADING_ID}
          tabIndex={-1}
          className={`${headingClass} line-clamp-2`}
          title={heading !== undefined ? t`${heading} overview` : undefined}
        >
          {heading !== undefined ? (
            t`${heading} overview`
          ) : (
            <span
              aria-hidden="true"
              className={`inline-block h-[1lh] w-56 max-w-full rounded-lg bg-muted align-top ${skeletonPulseClass} animate-pulse`}
            />
          )}
        </h1>
        {data ? null : <LoadingStatus />}
      </header>
      <div className="grid gap-6">
        <div className="grid gap-3 sm:grid-cols-[8rem_minmax(0,1fr)_auto] sm:items-end">
          <YearSelect year={year} onChange={(y) => list.setFilters({ year: y })} />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <AsOfLine data={data} />
            <ReadingGuide
              topics={["risk", "project-risk", "time-elapsed"]}
              year={year}
              elapsedPercent={data?.year_elapsed_percent}
            />
          </div>
          <Link
            to="/workload"
            search={{ division_id: divisionId }}
            onMouseEnter={prefetchLoad}
            onFocus={prefetchLoad}
            className={buttonVariants({ variant: "outline", className: "pointer-coarse:h-11" })}
          >
            <UsersIcon aria-hidden="true" data-icon="inline-start" />
            {t`Weekly workload`}
          </Link>
        </div>
        <div aria-busy={busy || undefined} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <StatTile
            label={t`Objective achievement`}
            value={percent(data?.objective_achievement)}
            help={t`Mean of measured objectives’ achievement. Each KPI counts at most ${cap}%.`}
            busy={busy}
          />
          <StatTile
            label={t`KPI achievement`}
            value={percent(data?.kpi_achievement)}
            help={t`Mean of KPIs with an actual. Each KPI counts at most ${cap}%.`}
            busy={busy}
          />
          <StatTile
            label={t`KPIs needing actuals`}
            value={
              data ? (
                data.kpis_needing_checkin > 0 ? (
                  <Link
                    to="/division/kpis"
                    search={{
                      from: "overview",
                      division: divisionId,
                      year: search.year,
                      needs_checkin: true,
                    }}
                    className="underline underline-offset-4"
                  >
                    {format.number(data.kpis_needing_checkin)}
                  </Link>
                ) : (
                  format.number(0)
                )
              ) : undefined
            }
            note={
              data && data.kpis_checkin_overdue > 0 ? (
                <StatusBadge tone="late" icon={ClockIcon}>
                  <Plural
                    value={data.kpis_checkin_overdue}
                    one="# KPI overdue"
                    other="# KPIs overdue"
                  />
                </StatusBadge>
              ) : null
            }
            help={t`No actual for the period yet. Overdue from day 7 after the period ends.`}
            busy={busy}
          />
          <StatTile
            label={t`Overdue tasks`}
            value={
              data ? (
                data.overdue_task_count > 0 ? (
                  <Link
                    to="/overview/overdue-tasks"
                    search={{ division: divisionId }}
                    className="underline underline-offset-4"
                  >
                    {format.number(data.overdue_task_count)}
                  </Link>
                ) : (
                  format.number(0)
                )
              ) : undefined
            }
            help={t`Open tasks past their due date`}
            busy={busy}
          />
        </div>
        <div aria-busy={busy || undefined} className="grid gap-3 sm:grid-cols-3">
          <RiskTile
            label={t`Objectives ${year}`}
            counts={data?.objectives}
            busy={busy}
            countLink={(risk) => ({
              to: "/division",
              search: { from: "overview", division: divisionId, year: search.year, risk },
            })}
            notMeasuredLink={{
              to: "/division",
              search: {
                from: "overview",
                division: divisionId,
                year: search.year,
                risk: "not_measured",
              },
            }}
          />
          <RiskTile
            label={t`KPIs ${year}`}
            counts={data?.kpis}
            busy={busy}
            monitoring
            countLink={(risk) => ({
              to: "/division/kpis",
              search: { from: "overview", division: divisionId, year: search.year, risk },
            })}
            notMeasuredLink={{
              to: "/division/kpis",
              search: {
                from: "overview",
                division: divisionId,
                year: search.year,
                risk: "not_measured",
              },
            }}
          />
          <RiskTile
            label={t`Active projects`}
            counts={data?.projects}
            busy={busy}
            countLink={
              projectsArea
                ? (risk) => ({
                    to: "/projects",
                    search: { from: "overview", division_id: divisionId, status: "active", risk },
                  })
                : undefined
            }
          />
        </div>
        <DivisionTopLists query={query} data={data} />
      </div>
    </>
  );
}
