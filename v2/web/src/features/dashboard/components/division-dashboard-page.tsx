// J-V4 division dashboard (GET /dashboard/divisions/{id}?year=), at /overview?division=<id>:
// achievement and risk counts of the division, the overdue-task count, and the top late/at-risk
// objectives, KPIs, projects and overdue tasks (the API picks and orders them). Unreadable division
// → 404 (not visible), readable but not allowed (staff) → 403.
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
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
import { RiskTile } from "@/features/dashboard/components/risk-counts";
import { RiskHelp } from "@/shared/display/risk-help";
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
  // Keep previous data only for a year switch of the same division, never another division's.
  const data = query.data?.division.id === divisionId ? query.data : undefined;
  const busy = query.isPlaceholderData;
  const projectsArea = useRoleHasArea("/projects");
  // The shared divisions lookup (usually cached) names the heading before the dashboard arrives, so
  // a long name that wraps doesn't push the page down later.
  const knownName = useDivisionLookup().data?.byId.get(divisionId)?.name;
  const heading = data?.division.name ?? knownName;
  // "Operations – Overview – Palemo" (D-18, F-r5-031).
  useRecordPageDocumentTitle(heading, t`Overview`);

  if (query.error && !data)
    return (
      <DashboardError
        error={query.error}
        onRetry={() => void query.refetch()}
        title={t`Division overview couldn’t be loaded`}
        // The header and Year control stay, so another year can be picked (D-14).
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
  const late = data ? format.number(data.kpis_checkin_overdue) : "";
  const percent = (value: number | null | undefined) =>
    value === undefined ? undefined : value === null ? <NotMeasured /> : format.percent(value);

  return (
    <>
      <header className="mb-6 grid gap-2 md:mb-8">
        {/* The shared breadcrumb of level-2 pages (IA-26, D-19, F-r4-036). */}
        <div onMouseEnter={prefetchAll} onFocus={prefetchAll} className="min-w-0">
          <DetailBreadcrumb
            crumbs={[
              { label: t`Overview`, link: { to: "/overview", search: { year: search.year } } },
            ]}
            current={heading !== undefined ? t`${heading} overview` : ""}
          />
        </div>
        {/* At most two lines (full name in `title`; screen readers read all of it), so a long
            name arriving after the one-line skeleton moves the page by one line at most. */}
        <h1
          id={PAGE_HEADING_ID}
          tabIndex={-1}
          className={`${headingClass} line-clamp-2`}
          title={heading !== undefined ? t`${heading} overview` : undefined}
        >
          {/* Own heading, not the division's name alone: /division?division= is the division
              object, this is its overview (IA-1, F-r3-009). */}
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
          <AsOfLine data={data} />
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
          {/* KPIs whose check-in is due or late this period; opens Division › KPIs filtered by
              "Needs check-in" (contract-web.md §D). */}
          <StatTile
            label={t`KPIs needing check-in`}
            value={
              data ? (
                data.kpis_needing_checkin > 0 ? (
                  <Link
                    to="/division/kpis"
                    search={{ division: divisionId, year: search.year, needs_checkin: true }}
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
                  {t`${late} check-in late`}
                </StatusBadge>
              ) : null
            }
            help={t`No check-in for the period yet. Late from day 7 after the period ends.`}
            busy={busy}
          />
          <StatTile
            label={t`Overdue tasks`}
            value={
              data ? (
                data.overdue_task_count > 0 ? (
                  // The full list (GET /tasks?overdue=true), like the risk counts below (IA-15).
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
          {/* Counts open the filtered lists (IA-15, F-r3-031): the division's objectives and
              KPIs, and projects when the role has the Projects area (F-r4-007). */}
          <RiskTile
            label={t`Objectives ${year}`}
            help={<RiskHelp />}
            counts={data?.objectives}
            busy={busy}
            measured
            countLink={(risk) => ({
              to: "/division",
              search: { division: divisionId, year: search.year, risk },
            })}
            notMeasuredLink={{
              to: "/division",
              search: { division: divisionId, year: search.year, risk: "not_measured" },
            }}
          />
          <RiskTile
            label={t`KPIs ${year}`}
            help={<RiskHelp />}
            counts={data?.kpis}
            busy={busy}
            measured
            monitoring
            countLink={(risk) => ({
              to: "/division/kpis",
              search: { division: divisionId, year: search.year, risk },
            })}
            notMeasuredLink={{
              to: "/division/kpis",
              search: { division: divisionId, year: search.year, risk: "not_measured" },
            }}
          />
          <RiskTile
            label={t`Active projects`}
            help={<RiskHelp kind="project" />}
            counts={data?.projects}
            busy={busy}
            countLink={
              projectsArea
                ? (risk) => ({
                    to: "/projects",
                    search: { division_id: divisionId, status: "active", risk },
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
