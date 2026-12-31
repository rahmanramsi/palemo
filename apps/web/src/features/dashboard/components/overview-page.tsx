import { plural } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import { useQueryClient } from "@tanstack/react-query";
import { getRouteApi } from "@tanstack/react-router";

import { Forbidden } from "@/app/access-pages";
import type { DashboardDivisionSummary } from "@/api/generated/model/dashboardDivisionSummary";
import {
  AsOfLine,
  DashboardError,
  isPageForbidden,
  useThisYear,
} from "@/features/dashboard/components/dashboard-controls";
import { DashboardDivisionPage } from "@/features/dashboard/components/division-dashboard-page";
import { OverviewFrame } from "@/features/dashboard/components/overview-frame";
import { LateLine } from "@/features/dashboard/components/late-line";
import { ScoreBar, ScoreLegend, usePointsText } from "@/features/dashboard/components/score-bar";
import { NotMeasured } from "@/features/dashboard/components/not-measured";
import { byScoreThenName } from "@/features/dashboard/division-score";
import { asListQuery } from "@/features/dashboard/list-adapter";
import { PanelLink, panelRowsClass } from "@/features/dashboard/panel/panel-link";
import { prefetchOverview, useDashboardOverview } from "@/features/dashboard/queries";
import { ReadingGuide } from "@/features/objectives/components/reading-guide";
import { EmptyState } from "@/shared/async/empty-state";
import { DataTable } from "@/shared/data-table/data-table";
import { useFormat } from "@/shared/lib/format";
import { useRememberListSearch } from "@/shared/lib/list-memory";
import { todayInZone } from "@/shared/lib/org-date";

const routeApi = getRouteApi("/_app/overview/");

const OVERVIEW_LIST_PARAMS = ["division"] as const;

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
  const shownYear = data?.year ?? year;
  const guide = (
    <ReadingGuide
      topics={[
        "division-score",
        ...(year < thisYear ? (["late"] as const) : []),
        "late-projects",
        "division-order",
      ]}
    />
  );

  if (isPageForbidden(query.error, data !== undefined)) return <Forbidden embedded />;
  if (query.error && !data)
    return (
      <OverviewFrame year={year} title={t`Performance`} guide={guide} scrollName="performance">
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
    <OverviewFrame
      year={year}
      title={t`Performance`}
      guide={guide}
      scrollName="performance"
      toolbar={!data || data.divisions.some((d) => d.score !== null) ? <ScoreLegend /> : <span />}
    >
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
        rowClassName="relative h-14"
        cardSkeletonClassName="h-39"
        cardsBelow="container"
        narrow="rows"
        className={panelRowsClass}
        columns={[
          {
            id: "division",
            header: t`Division`,
            rowHeader: true,
            minWidth: "8.5rem",
            cell: (d) => <DivisionLink row={d} year={search.year} />,
          },
          {
            id: "score",
            header: t`Final score`,
            width: "5.5rem",
            grow: 9,
            cell: (d) => <Score value={d.score} />,
          },
          {
            id: "bar",
            header: t`Parts of the final score`,
            headerHidden: true,
            width: "7rem",
            grow: 20,
            cell: (d) => <ScoreBar row={d} />,
          },
          {
            id: "kpi_achievement",
            header: t`KPI achievement`,
            width: "6.75rem",
            grow: 10,
            cell: (d) => <Achievement value={d.objective_achievement} />,
          },
          {
            id: "projects",
            header: t`Projects`,
            width: "12rem",
            grow: 18,
            cell: (d) => (
              <span className="whitespace-nowrap">
                <ProjectPoints row={d} />
              </span>
            ),
          },
          {
            id: "attention",
            header: t`Late`,
            width: "8rem",
            grow: 20,
            cell: (d) => <Attention row={d} year={shownYear} />,
          },
        ]}
        renderCard={(d) => <DivisionRow row={d} year={shownYear} linkYear={search.year} />}
        empty={<EmptyState title={t`No divisions to show`} />}
      />
    </OverviewFrame>
  );
}

function Score({ value }: { value: number | null }) {
  const format = useFormat();
  return (
    <span className="font-numeric text-xl leading-8 font-semibold tabular-nums">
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
    <span className="font-numeric tabular-nums">
      {row.score === null ? null : `${pointsText(row.project_points)} · `}
      <span className="text-muted-foreground">{t`${onTime} of ${counted} on time`}</span>
    </span>
  );
}

function hasAttention(row: DashboardDivisionSummary, currentYear: boolean): boolean {
  return row.kpis.late > 0 || (currentYear && row.projects.late > 0);
}

function Attention({ row, year }: { row: DashboardDivisionSummary; year: number }) {
  const currentYear = year === useThisYear();
  const { kpis, projects, division } = row;
  if (!hasAttention(row, currentYear)) return null;
  return (
    <span className="font-numeric flex flex-wrap gap-x-4 text-sm whitespace-nowrap tabular-nums">
      {kpis.late > 0 ? (
        <LateLine
          link={{
            to: "/division",
            search: { from: "overview", division: division.id, year, group: "kpi", risk: "late" },
          }}
        >
          {plural(kpis.late, { one: "# KPI late", other: "# KPIs late" })}
        </LateLine>
      ) : null}
      {currentYear && projects.late > 0 ? (
        <LateLine
          link={{
            to: "/projects",
            search: { from: "overview", division: division.id, status: "active", risk: "late" },
          }}
        >
          {plural(projects.late, { one: "# project late", other: "# projects late" })}
        </LateLine>
      ) : null}
    </span>
  );
}

function DivisionLink({ row, year }: { row: DashboardDivisionSummary; year: number | undefined }) {
  const queryClient = useQueryClient();
  const prefetch = () => prefetchOverview(queryClient, { division: row.division.id, year });
  return (
    <PanelLink record={{ kind: "division", id: row.division.id }} onIntent={prefetch}>
      {row.division.name}
    </PanelLink>
  );
}

function DivisionRow({
  row,
  year,
  linkYear,
}: {
  row: DashboardDivisionSummary;
  year: number;
  linkYear: number | undefined;
}) {
  const { t } = useLingui();
  const currentYear = year === useThisYear();
  return (
    <div className="relative grid grid-cols-[minmax(0,1fr)] gap-1.5 px-4 py-3 text-sm has-[[data-current]]:bg-selected">
      <div className="flex items-center justify-between gap-4">
        <DivisionLink row={row} year={linkYear} />
        <span className="shrink-0">
          <span className="sr-only">{t`Final score`} </span>
          <Score value={row.score} />
        </span>
      </div>
      <div className="py-1 empty:hidden">
        <ScoreBar row={row} />
      </div>
      <dl className="grid grid-cols-[minmax(0,1fr)] gap-1 [overflow-wrap:anywhere]">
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
