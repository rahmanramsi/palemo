// J-M1 overview of all visible divisions (GET /dashboard/overview?year=): totals as risk tiles and
// one row/card per division with objective and KPI achievement and risk counts. Every number is the
// API's; the only client work is ordering (risky divisions first, UX §7.6) and formatting.
// `/overview?division=<id>` renders the division dashboard instead (J-V4).
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import { useQueryClient } from "@tanstack/react-query";
import { getRouteApi, Link, type LinkOptions } from "@tanstack/react-router";
import { ArrowDownWideNarrowIcon } from "lucide-react";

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
import { RiskHelp } from "@/shared/display/risk-help";
import { asListQuery } from "@/features/dashboard/list-adapter";
import { prefetchOverview, useDashboardOverview } from "@/features/dashboard/queries";
import { EmptyState } from "@/shared/async/empty-state";
import { PageHeader } from "@/shared/components/page";
import { useRoleHasArea } from "@/app/shell/use-page-title";
import { DataTable } from "@/shared/data-table/data-table";
import { useListSearch } from "@/shared/data-table/use-list-search";
import { HelpPopover } from "@/shared/display/help-popover";
import { ProgressBar } from "@/shared/display/progress-bar";
import { KPI_ACHIEVEMENT_CAP } from "@/shared/display/capped-achievement-help";
import { useFormat } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";

const title = msg`Overview`;
const routeApi = getRouteApi("/_app/overview/");

/** 2 = something late, 1 = something at risk, 0 = neither (ordering only; nothing is displayed). */
function riskTier(d: DashboardDivisionSummary): number {
  const groups = [d.objectives, d.kpis, d.projects];
  if (groups.some((g) => g.late > 0)) return 2;
  if (groups.some((g) => g.at_risk > 0)) return 1;
  return 0;
}

export function DashboardOverviewPage() {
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
        title={t`Overview couldn’t be loaded`}
        // The header and Year control stay, so another year can be picked (D-14).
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

  // Stable sort: API order (by name) within each tier.
  // Paged like the other lists (IA-26): late and at-risk divisions land on the first page.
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
          <AsOfLine data={data} />
        </div>
        <div aria-busy={busy || undefined} className="grid gap-3 sm:grid-cols-3">
          {/* A count opens its filtered list where one exists for the role (IA-15, F-r4-008):
              objectives and KPIs when the overview covers one division (their lists are per
              division), projects when the role has the Projects area (not admins, F-r4-007). */}
          <RiskTile
            label={t`Objectives ${year}`}
            help={<RiskHelp />}
            counts={data?.totals.objectives}
            busy={busy}
            measured
            countLink={
              onlyDivision
                ? (risk) => ({
                    to: "/division",
                    search: { division: onlyDivision, year: search.year, risk },
                  })
                : undefined
            }
            notMeasuredLink={
              onlyDivision
                ? {
                    to: "/division",
                    search: { division: onlyDivision, year: search.year, risk: "not_measured" },
                  }
                : undefined
            }
          />
          <RiskTile
            label={t`KPIs ${year}`}
            help={<RiskHelp />}
            counts={data?.totals.kpis}
            busy={busy}
            measured
            monitoring
            countLink={
              onlyDivision
                ? (risk) => ({
                    to: "/division/kpis",
                    search: { division: onlyDivision, year: search.year, risk },
                  })
                : undefined
            }
            notMeasuredLink={
              onlyDivision
                ? {
                    to: "/division/kpis",
                    search: { division: onlyDivision, year: search.year, risk: "not_measured" },
                  }
                : undefined
            }
          />
          <RiskTile
            label={t`Active projects`}
            help={<RiskHelp kind="project" />}
            counts={data?.totals.projects}
            busy={busy}
            countLink={
              projectsArea
                ? (risk) => ({ to: "/projects", search: { status: "active", risk } })
                : undefined
            }
          />
        </div>
        <section aria-labelledby="divisions-heading" className="grid gap-3">
          {/* One heading with the year, the same text as the table's caption (W-4, W-6). */}
          {/* The sort rule sits with the heading, so it stays reachable in the card layout below
              md, where the table header is hidden (F-r5-009). */}
          <div className="flex items-center gap-1">
            <h2 id="divisions-heading" className="font-heading text-lg font-semibold">
              {t`Divisions ${year}`}
            </h2>
            <HelpPopover
              label={t`Sort order`}
            >{t`Late first, then at risk, then by name`}</HelpPopover>
          </div>
          {/* Card layout below md hides the table header and its "?": the rules once above the
              cards (F-r5-009). */}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground md:hidden">
            <span className="inline-flex items-center gap-1">
              {t`Objective achievement`}
              <ObjectiveAchievementHelp />
            </span>
            <span className="inline-flex items-center gap-1">
              {t`KPI achievement`}
              <KpiAchievementHelp />
            </span>
            <span className="inline-flex items-center gap-1">
              {t`Risk`}
              <RiskHelp />
            </span>
          </div>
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
                header: (
                  <span className="inline-flex items-center gap-1">
                    {t`Objective achievement`}
                    <ObjectiveAchievementHelp />
                  </span>
                ),
                className: "w-44",
                cell: (d) => (
                  <ProgressBar value={d.objective_achievement} label={t`Objective achievement`} />
                ),
              },
              {
                id: "kpi_achievement",
                header: (
                  <span className="inline-flex items-center gap-1">
                    {t`KPI achievement`}
                    <KpiAchievementHelp />
                  </span>
                ),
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

function ObjectiveAchievementHelp({ className }: { className?: string }) {
  const { t } = useLingui();
  const cap = KPI_ACHIEVEMENT_CAP;
  return (
    <HelpPopover label={t`Objective achievement`} {...(className ? { className } : {})}>
      {t`Mean of measured objectives’ achievement. Each KPI counts at most ${cap}%.`}
    </HelpPopover>
  );
}

function KpiAchievementHelp({ className }: { className?: string }) {
  const { t } = useLingui();
  const cap = KPI_ACHIEVEMENT_CAP;
  return (
    <HelpPopover label={t`KPI achievement`} {...(className ? { className } : {})}>
      {t`Mean of KPIs with an actual. Each KPI counts at most ${cap}%.`}
    </HelpPopover>
  );
}

/** A division's objective risk badges open Division › Objectives filtered by that risk. */
function objectiveRiskLink(division: string, year: number | undefined) {
  return (risk: RiskStatus): LinkOptions => ({ to: "/division", search: { division, year, risk } });
}

/** A division's KPI risk badges open Division › KPIs filtered by that risk. */
function kpiRiskLink(division: string, year: number | undefined) {
  return (risk: RiskStatus): LinkOptions => ({
    to: "/division/kpis",
    search: { division, year, risk },
  });
}

/**
 * "n need check-in" under a division's KPI counts: opens Division › KPIs filtered by "Needs
 * check-in" (contract-web.md §D, same link rule as the risk counts). Nothing when 0.
 */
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
    <Link
      to="/division/kpis"
      search={{ division: row.division.id, year, needs_checkin: true }}
      // Above the card-wide division link (stretched ::after) on phone cards.
      className="relative z-10 w-fit text-xs underline underline-offset-4"
    >
      {t`${count} need check-in`}
    </Link>
  );
}

/** `stretched`: on a phone card the link's ::after covers the whole card (one target). */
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
        <ProgressBar value={row.objective_achievement} label={t`Objective achievement`} />
        <span className="text-muted-foreground">{t`KPI achievement`}</span>
        <ProgressBar value={row.kpi_achievement} label={t`KPI achievement`} />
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
