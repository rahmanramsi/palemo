import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import { useQueryClient } from "@tanstack/react-query";
import { getRouteApi, Link, type LinkOptions } from "@tanstack/react-router";
import { ArrowDownWideNarrowIcon } from "lucide-react";

import { ActiveDivisionLink } from "@/app/active-division";
import type { DashboardDivisionSummary } from "@/api/generated/model/dashboardDivisionSummary";
import type { RiskStatus } from "@/api/generated/model/riskStatus";
import { DashboardDivisionPage } from "@/features/dashboard/components/division-dashboard-page";
import {
  AsOfLine,
  DashboardError,
  useThisYear,
  YearSelect,
} from "@/features/dashboard/components/dashboard-controls";
import { RiskCountsInline, RiskTile } from "@/features/dashboard/components/risk-counts";
import { asListQuery } from "@/features/dashboard/list-adapter";
import { ReadingGuide } from "@/features/objectives/components/reading-guide";
import { prefetchOverview, useDashboardOverview } from "@/features/dashboard/queries";
import { EmptyState } from "@/shared/async/empty-state";
import { PageHeader } from "@/shared/components/page";
import { useRoleHasArea } from "@/app/shell/use-page-title";
import { DataTable } from "@/shared/data-table/data-table";
import { useListSearch } from "@/shared/data-table/use-list-search";
import { useRememberListSearch } from "@/shared/lib/list-memory";
import { ProgressBar } from "@/shared/display/progress-bar";
import { useFormat } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";

const title = msg`Performance`;
const routeApi = getRouteApi("/_app/overview/");

function riskTier(d: DashboardDivisionSummary): number {
  const groups = [d.objectives, d.kpis, d.projects];
  if (groups.some((g) => g.late > 0)) return 2;
  if (groups.some((g) => g.at_risk > 0)) return 1;
  return 0;
}

const OVERVIEW_LIST_PARAMS = ["division", "year"] as const;

export function DashboardOverviewPage() {
  useRememberListSearch(OVERVIEW_LIST_PARAMS);
  const { division } = routeApi.useSearch();
  if (division) return <DashboardDivisionPage divisionId={division} />;
  return <OverviewContent />;
}

function OverviewContent() {
  const { t } = useLingui();
  const search = routeApi.useSearch();
  const list = useListSearch();
  const thisYear = useThisYear();
  const year = search.year ?? thisYear;
  const query = useDashboardOverview(year);
  const data = query.data;
  const busy = query.isPlaceholderData;
  const projectsArea = useRoleHasArea("/projects");

  if (query.error && !data)
    return (
      <DashboardError
        error={query.error}
        onRetry={() => void query.refetch()}
        title={t`Performance couldn’t be loaded`}
        header={
          <>
            <PageHeader title={title} />
            <div className="mb-6 sm:w-32">
              <YearSelect year={year} onChange={(y) => list.setFilters({ year: y })} />
            </div>
          </>
        }
      />
    );

  const rows = asListQuery(
    query,
    (d) => d.divisions.toSorted((a, b) => riskTier(b) - riskTier(a)),
    { cursor: search.cursor, limit: search.limit },
  );

  const onlyDivision =
    data && data.divisions.length === 1 && !data.truncated
      ? data.divisions[0]?.division.id
      : undefined;

  return (
    <>
      <PageHeader title={title} />
      <div className="grid gap-6">
        <div className="grid gap-3 sm:grid-cols-[8rem_minmax(0,1fr)] sm:items-end">
          <YearSelect year={year} onChange={(y) => list.setFilters({ year: y })} />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <AsOfLine data={data} />
            <ReadingGuide
              topics={[
                "division-achievement",
                "risk",
                "project-risk",
                "time-elapsed",
                "division-order",
              ]}
              year={year}
              elapsedPercent={data?.year_elapsed_percent}
            />
          </div>
        </div>
        <div aria-busy={busy || undefined} className="grid gap-3 sm:grid-cols-3">
          <RiskTile
            label={<YearLabel label={t`Objectives`} year={year} />}
            counts={data?.totals.objectives}
            busy={busy}
            countLink={
              onlyDivision
                ? (risk) => ({
                    to: "/division",
                    search: { from: "overview", year: search.year, risk },
                  })
                : undefined
            }
            notMeasuredLink={
              onlyDivision
                ? {
                    to: "/division",
                    search: {
                      from: "overview",
                      year: search.year,
                      risk: "not_measured",
                    },
                  }
                : undefined
            }
          />
          <RiskTile
            label={<YearLabel label={t`KPIs`} year={year} />}
            counts={data?.totals.kpis}
            busy={busy}
            monitoring
            countLink={
              onlyDivision
                ? (risk) => ({
                    to: "/division/kpis",
                    search: { from: "overview", year: search.year, risk },
                  })
                : undefined
            }
            notMeasuredLink={
              onlyDivision
                ? {
                    to: "/division/kpis",
                    search: {
                      from: "overview",
                      year: search.year,
                      risk: "not_measured",
                    },
                  }
                : undefined
            }
          />
          <RiskTile
            label={t`Active projects`}
            counts={data?.totals.projects}
            busy={busy}
            countLink={
              projectsArea
                ? (risk) => ({
                    to: "/projects",
                    search: { from: "overview", status: "active", risk },
                  })
                : undefined
            }
          />
        </div>
        <section aria-labelledby="divisions-heading" className="grid gap-3">
          <h2 id="divisions-heading" className="sr-only">
            {t`Divisions ${year}`}
          </h2>
          {data?.truncated ? (
            <p role="note" className="text-sm text-muted-foreground">
              {t`Showing first 500 divisions · Totals include all`}
            </p>
          ) : null}
          <DataTable<DashboardDivisionSummary>
            caption={t`Divisions ${year}`}
            errorTitle={t`Divisions couldn’t be loaded`}
            query={rows}
            getRowKey={(d) => d.division.id}
            skeletonRows={5}
            paginationLabel={t`Divisions pages`}
            rowClassName="h-16"
            cardSkeletonClassName="h-[13.5rem]"
            columns={[
              {
                id: "division",
                header: (
                  <span className="inline-flex items-center gap-1">
                    {t`Division`}
                    <ArrowDownWideNarrowIcon
                      aria-hidden="true"
                      className="size-3.5 text-muted-foreground"
                    />
                  </span>
                ),
                rowHeader: true,
                className: "max-w-56",
                cell: (d) => <DivisionLink row={d} year={search.year} />,
              },
              {
                id: "objective_achievement",
                header: t`Objective achievement`,
                className: "w-44",
                cell: (d) => (
                  <ProgressBar value={d.objective_achievement} label={t`Objective achievement`} />
                ),
              },
              {
                id: "kpi_achievement",
                header: t`KPI achievement`,
                className: "w-44",
                cell: (d) => <ProgressBar value={d.kpi_achievement} label={t`KPI achievement`} />,
              },
              {
                id: "objectives",
                header: t`Objectives`,
                cell: (d) => (
                  <RiskCountsInline
                    counts={d.objectives}
                    link={objectiveRiskLink(d.division.id, search.year)}
                  />
                ),
              },
              {
                id: "kpis",
                header: t`KPIs`,
                cell: (d) => (
                  <span className="grid gap-1">
                    <RiskCountsInline
                      counts={d.kpis}
                      link={kpiRiskLink(d.division.id, search.year)}
                    />
                    <NeedsCheckinLink row={d} year={search.year} />
                  </span>
                ),
              },
              {
                id: "projects",
                header: t`Projects`,
                cell: (d) => <RiskCountsInline counts={d.projects} />,
              },
            ]}
            renderCard={(d) => <DivisionCard row={d} year={search.year} />}
            empty={<EmptyState title={t`No divisions to show`} />}
          />
        </section>
      </div>
    </>
  );
}

function YearLabel({ label, year }: { label: string; year: number }) {
  return (
    <>
      {label} <span className="sr-only">{year}</span>
    </>
  );
}

function objectiveRiskLink(division: string, year: number | undefined) {
  return (risk: RiskStatus): LinkOptions => ({
    to: "/division",
    search: { from: "overview", division, year, risk },
  });
}

function kpiRiskLink(division: string, year: number | undefined) {
  return (risk: RiskStatus): LinkOptions => ({
    to: "/division/kpis",
    search: { from: "overview", division, year, risk },
  });
}

function NeedsCheckinLink({
  row,
  year,
}: {
  row: DashboardDivisionSummary;
  year: number | undefined;
}) {
  const { t } = useLingui();
  const format = useFormat();
  if (row.kpis_needing_checkin <= 0) return null;
  const count = format.number(row.kpis_needing_checkin);
  return (
    <ActiveDivisionLink
      divisionId={row.division.id}
      to="/division/kpis"
      search={{ from: "overview", year, needs_checkin: true }}
      className="relative z-10 w-fit text-xs underline underline-offset-4"
    >
      {t`${count} need actuals`}
    </ActiveDivisionLink>
  );
}

function DivisionLink({
  row,
  year,
  stretched = false,
}: {
  row: DashboardDivisionSummary;
  year: number | undefined;
  stretched?: boolean;
}) {
  const queryClient = useQueryClient();
  const prefetch = () => prefetchOverview(queryClient, { division: row.division.id, year });
  return (
    <Link
      to="/overview"
      search={{ division: row.division.id, year }}
      onMouseEnter={prefetch}
      onFocus={prefetch}
      className={cn(
        "font-medium [overflow-wrap:anywhere] underline-offset-4 hover:underline focus-visible:underline",
        stretched && "outline-none after:absolute after:inset-0 after:rounded-xl",
      )}
    >
      {row.division.name}
    </Link>
  );
}

function DivisionCard({ row, year }: { row: DashboardDivisionSummary; year: number | undefined }) {
  const { t } = useLingui();
  const id = row.division.id;
  const lines = [
    {
      key: "objectives",
      label: t`Objectives`,
      counts: row.objectives,
      link: objectiveRiskLink(id, year),
    },
    { key: "kpis", label: t`KPIs`, counts: row.kpis, link: kpiRiskLink(id, year) },
    { key: "projects", label: t`Projects`, counts: row.projects, link: undefined },
  ];
  return (
    <div className="relative grid grid-cols-[minmax(0,1fr)] gap-2 rounded-xl border bg-card p-3 [overflow-wrap:anywhere] has-[a:focus-visible]:outline-2 has-[a:focus-visible]:outline-offset-2 has-[a:focus-visible]:outline-ring">
      <DivisionLink row={row} year={year} stretched />
      <div className="grid gap-1 text-sm">
        <span className="text-muted-foreground">{t`Objective achievement`}</span>
        <ProgressBar
          emptyAtStart
          value={row.objective_achievement}
          label={t`Objective achievement`}
        />
        <span className="text-muted-foreground">{t`KPI achievement`}</span>
        <ProgressBar emptyAtStart value={row.kpi_achievement} label={t`KPI achievement`} />
      </div>
      <dl className="grid gap-1 text-sm">
        {lines.map((l) => (
          <div key={l.key} className="flex flex-wrap items-center justify-between gap-2">
            <dt className="text-muted-foreground">{l.label}</dt>
            <dd className="grid justify-items-end gap-1">
              <RiskCountsInline counts={l.counts} link={l.link} />
              {l.key === "kpis" ? <NeedsCheckinLink row={row} year={year} /> : null}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
