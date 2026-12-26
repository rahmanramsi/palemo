import { plural } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import { useQueryClient } from "@tanstack/react-query";
import { getRouteApi, Link } from "@tanstack/react-router";

import type { DashboardDivisionSummary } from "@/api/generated/model/dashboardDivisionSummary";
import {
  AsOfLine,
  DashboardError,
  useThisYear,
} from "@/features/dashboard/components/dashboard-controls";
import { DashboardDivisionPage } from "@/features/dashboard/components/division-dashboard-page";
import { OverviewFrame } from "@/features/dashboard/components/overview-frame";
import { RiskLine } from "@/features/dashboard/components/risk-counts";
import { ScoreBar, ScoreLegend, usePointsText } from "@/features/dashboard/components/score-bar";
import { NotMeasured } from "@/features/dashboard/components/stat-tile";
import { byScoreThenName } from "@/features/dashboard/division-score";
import { asListQuery } from "@/features/dashboard/list-adapter";
import { prefetchOverview, useDashboardOverview } from "@/features/dashboard/queries";
import { ReadingGuide } from "@/features/objectives/components/reading-guide";
import { EmptyState } from "@/shared/async/empty-state";
import { DataTable } from "@/shared/data-table/data-table";
import { useFormat } from "@/shared/lib/format";
import { useRememberListSearch } from "@/shared/lib/list-memory";
import { todayInZone } from "@/shared/lib/org-date";
import { cn } from "@/shared/lib/utils";

const routeApi = getRouteApi("/_app/overview/");

const OVERVIEW_LIST_PARAMS = ["division", "year"] as const;

export function DashboardOverviewPage() {
  useRememberListSearch(OVERVIEW_LIST_PARAMS);
  const { division } = routeApi.useSearch();
  if (division) return <DashboardDivisionPage divisionId={division} />;
  return <OverviewContent />;
}

function OverviewContent() {
  const { t } = useLingui();
  const format = useFormat();
  const search = routeApi.useSearch();
  const thisYear = useThisYear();
  const year = search.year ?? thisYear;
  const query = useDashboardOverview(year);
  const data = query.data;
  const guide = (
    <ReadingGuide topics={["division-score", "risk", "project-risk", "division-order"]} />
  );

  if (query.error && !data)
    return (
      <OverviewFrame year={year} title={t`Performance`} guide={guide}>
        <DashboardError
          error={query.error}
          onRetry={() => void query.refetch()}
          title={t`Performance couldn’t be loaded`}
        />
      </OverviewFrame>
    );

  const rows = asListQuery(query, (d) => d.divisions.toSorted(byScoreThenName), {
    cursor: search.cursor,
    limit: search.limit,
  });
  const outdated = data && data.as_of !== todayInZone(format.timeZone);

  return (
    <OverviewFrame year={year} title={t`Performance`} guide={guide}>
      {outdated ? <AsOfLine data={data} /> : null}
      {data?.truncated ? (
        <p role="note" className="text-sm text-muted-foreground">
          {t`Showing first 500 divisions`}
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
        cardSkeletonClassName="h-44"
        cardsBelow="container"
        columns={[
          {
            id: "division",
            header: t`Division`,
            rowHeader: true,
            minWidth: "9rem",
            className: "max-w-64",
            cell: (d) => <DivisionLink row={d} year={search.year} />,
          },
          {
            id: "score",
            header: t`Final score`,
            className: "w-24 whitespace-nowrap",
            cell: (d) => <Score value={d.score} />,
          },
          {
            id: "bar",
            header: t`Parts of the final score`,
            headerHidden: true,
            className: "w-1/6 min-w-28",
            cell: (d) => <ScoreBar row={d} />,
          },
          {
            id: "kpi_achievement",
            header: t`KPI achievement`,
            className: "w-28",
            cell: (d) => <Achievement value={d.objective_achievement} />,
          },
          {
            id: "projects",
            header: t`Projects`,
            cell: (d) => <ProjectPoints row={d} />,
          },
          {
            id: "attention",
            header: t`Needs attention`,
            cell: (d) => <Attention row={d} year={year} />,
          },
        ]}
        renderCard={(d) => <DivisionCard row={d} year={year} />}
        empty={<EmptyState title={t`No divisions to show`} />}
      />
      {data && data.divisions.some((d) => d.score !== null) ? <ScoreLegend /> : null}
    </OverviewFrame>
  );
}

function Score({ value }: { value: number | null }) {
  const format = useFormat();
  return (
    <span className="font-numeric text-2xl leading-8 font-semibold tabular-nums">
      {value === null ? <NotMeasured /> : format.percent(value)}
    </span>
  );
}

function Achievement({ value }: { value: number | null }) {
  const format = useFormat();
  return (
    <span className="font-numeric tabular-nums">
      {value === null ? <NotMeasured /> : format.percent(value)}
    </span>
  );
}

function ProjectPoints({ row }: { row: DashboardDivisionSummary }) {
  const { t } = useLingui();
  const format = useFormat();
  const pointsText = usePointsText();
  if (row.projects_counted === 0)
    return (
      <>
        <span aria-hidden="true">–</span>
        <span className="sr-only">{t`No projects counted`}</span>
      </>
    );
  const onTime = format.number(row.projects_on_time);
  const counted = format.number(row.projects_counted);
  return (
    <span className="font-numeric whitespace-nowrap tabular-nums">
      {row.score === null ? null : `${pointsText(row.project_points)} · `}
      <span className="text-muted-foreground">{t`${onTime} of ${counted} on time`}</span>
    </span>
  );
}

function hasAttention(row: DashboardDivisionSummary, currentYear: boolean): boolean {
  return row.kpis.late > 0 || row.kpis.at_risk > 0 || (currentYear && row.projects.late > 0);
}

function Attention({ row, year }: { row: DashboardDivisionSummary; year: number }) {
  const currentYear = year === useThisYear();
  const { kpis, projects, division } = row;
  if (!hasAttention(row, currentYear)) return null;
  const kpiLink = (risk: "late" | "at_risk") => ({
    to: "/division/kpis" as const,
    search: {
      from: "overview" as const,
      year: currentYear ? undefined : year,
      risk,
    },
  });
  return (
    <span className="font-numeric flex flex-wrap gap-x-4 text-sm whitespace-nowrap tabular-nums">
      {kpis.late > 0 ? (
        <RiskLine status="late" divisionId={division.id} link={kpiLink("late")}>
          {plural(kpis.late, { one: "# KPI late", other: "# KPIs late" })}
        </RiskLine>
      ) : null}
      {kpis.at_risk > 0 ? (
        <RiskLine status="at_risk" divisionId={division.id} link={kpiLink("at_risk")}>
          {plural(kpis.at_risk, { one: "# KPI at risk", other: "# KPIs at risk" })}
        </RiskLine>
      ) : null}
      {currentYear && projects.late > 0 ? (
        <RiskLine
          status="late"
          divisionId={division.id}
          link={{
            to: "/projects",
            search: { from: "overview", status: "active", risk: "late" },
          }}
        >
          {plural(projects.late, { one: "# project late", other: "# projects late" })}
        </RiskLine>
      ) : null}
    </span>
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
      title={row.division.name}
      className={cn(
        "line-clamp-2 font-medium [overflow-wrap:anywhere] underline-offset-4 hover:underline focus-visible:underline",
        stretched && "outline-none after:absolute after:inset-0 after:rounded-xl",
      )}
    >
      {row.division.name}
    </Link>
  );
}

function DivisionCard({ row, year }: { row: DashboardDivisionSummary; year: number }) {
  const { t } = useLingui();
  const currentYear = year === useThisYear();
  return (
    <div className="relative grid grid-cols-[minmax(0,1fr)] gap-2 rounded-xl border bg-card p-3 text-sm has-[a:focus-visible]:outline-2 has-[a:focus-visible]:outline-offset-2 has-[a:focus-visible]:outline-ring">
      <DivisionLink row={row} year={currentYear ? undefined : year} stretched />
      <div className="flex items-center gap-3">
        <span className="sr-only">{t`Final score`}</span>
        <span className="min-w-17">
          <Score value={row.score} />
        </span>
        <ScoreBar row={row} className="min-w-0 flex-1" />
      </div>
      <dl className="grid gap-1">
        <div className="flex flex-wrap justify-between gap-x-3">
          <dt className="text-muted-foreground">{t`KPI achievement`}</dt>
          <dd>
            <Achievement value={row.objective_achievement} />
          </dd>
        </div>
        <div className="flex flex-wrap justify-between gap-x-3">
          <dt className="text-muted-foreground">{t`Projects`}</dt>
          <dd>
            <ProjectPoints row={row} />
          </dd>
        </div>
      </dl>
      {hasAttention(row, currentYear) ? <Attention row={row} year={year} /> : null}
    </div>
  );
}
