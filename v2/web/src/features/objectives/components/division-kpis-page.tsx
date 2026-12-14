// Division › KPIs (IA-36 sibling of /division, PLAN §4): the division's KPIs of one year
// (GET /kpis?division_id=&year=&risk=, cursor pagination) with their objective, inside the
// division frame. The target of "View all" and the KPI risk counts on the division overview.
// KPIs are edited on their objective's page; this list only links there (KPI name → KPI detail).
// Views (contract-web.md §C): "List" (default) and "By period" (`?view=periods`, KPI × periods,
// `include_periods=true`); filter "Needs check-in" (`?needs_checkin=true`, the target of the
// dashboard's `kpis_needing_checkin` count).
import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
import { getRouteApi, Link, Navigate, useNavigate } from "@tanstack/react-router";
import { ClockIcon, Rows3Icon, TableIcon } from "lucide-react";

import { isNotFoundError } from "@/api/client";
import type { KpiWithObjective } from "@/api/generated/model/kpiWithObjective";
import { useObjectiveAccess } from "@/features/objectives/access";
import { DivisionFrame } from "@/features/objectives/components/division-header";
import {
  KpiLastCheckinTrend,
  KpiName,
  KpiPic,
  KpiRisk,
  KpiScore,
} from "@/features/objectives/components/kpi-cells";
import { DivisionKpiPeriodsTable } from "@/features/objectives/components/division-kpis-periods";
import { DivisionPageProblem } from "@/features/objectives/components/division-page";
import {
  DivisionSwitcher,
  useDivisionChoice,
} from "@/features/objectives/components/division-switchers";
import { useDivisionArea } from "@/features/objectives/division-area";
import { useDivisionKpiList } from "@/features/objectives/kpi-list-queries";
import { useDivisionDetail } from "@/features/objectives/queries";
import { currentYear, yearOptions } from "@/features/objectives/year";
import { EmptyState } from "@/shared/async/empty-state";
import { DataTable } from "@/shared/data-table/data-table";
import { useListSearch } from "@/shared/data-table/use-list-search";
import { RiskHeader, RiskHelp } from "@/shared/display/risk-help";
import { riskStatusLabels, StatusBadge } from "@/shared/display/status-badge";
import { SelectField } from "@/shared/forms/select-field";
import { cn } from "@/shared/lib/utils";

const routeApi = getRouteApi("/_app/division/kpis");
const riskOptions = ["late", "at_risk", "on_track", "not_measured"] as const;

const linkClass =
  "[overflow-wrap:anywhere] underline-offset-4 hover:underline focus-visible:underline";

function ObjectiveOf({ row }: { row: KpiWithObjective }) {
  return (
    <Link
      to="/objectives/$objectiveId"
      params={{ objectiveId: row.objective.id }}
      className={linkClass}
    >
      {row.objective.name}
    </Link>
  );
}

/** The page's KPI list; the page and the table share one query (same key). */
function useDivisionKpis(divisionId: string | undefined, year: number) {
  const search = routeApi.useSearch();
  return useDivisionKpiList(divisionId, year, {
    limit: search.limit,
    risk: search.risk,
    needsCheckin: search.needs_checkin === true,
    periods: search.view === "periods",
    cursor: search.cursor,
  });
}

/** Check-in state of a KPI from the API's flags: "Late" (overdue) or "Due". */
function CheckinFlag({ row }: { row: KpiWithObjective }) {
  const { t } = useLingui();
  if (row.kpi.checkin_overdue) {
    return (
      <StatusBadge tone="late" icon={ClockIcon}>
        {t`Check-in late`}
      </StatusBadge>
    );
  }
  if (row.kpi.checkin_due) {
    return (
      <StatusBadge tone="at_risk" icon={ClockIcon}>
        {t`Check-in due`}
      </StatusBadge>
    );
  }
  return null;
}

/** KPI name (link to KPI detail via KpiName) with the check-in state. */
function KpiNameCell({ row }: { row: KpiWithObjective }) {
  return (
    <span className="grid gap-1">
      <KpiName kpi={row.kpi} />
      {row.kpi.needs_checkin ? (
        <span className="flex flex-wrap gap-1.5">
          <CheckinFlag row={row} />
        </span>
      ) : null}
    </span>
  );
}

/**
 * Period of the latest check-in (entry date in its tooltip) and the trend against the check-in
 * before it (both the API's); "–" for a KPI whose actual is not from check-ins.
 */
function LastCheckinCell({ row }: { row: KpiWithObjective }) {
  const { t } = useLingui();
  if (row.kpi.actual_source_v2 !== "checkins")
    return <span className="text-muted-foreground">–</span>;
  return <KpiLastCheckinTrend kpi={row.kpi} empty={t`No check-in`} />;
}

/** "List" / "By period" switch (links: the view is part of the URL). */
function ViewSwitch({ view }: { view: "list" | "periods" }) {
  const { t } = useLingui();
  const item = (active: boolean) =>
    cn(
      "inline-flex h-9 items-center gap-1.5 rounded-md px-3 text-sm font-medium pointer-coarse:h-11",
      active
        ? "bg-background text-foreground shadow-sm"
        : "text-muted-foreground hover:text-foreground",
    );
  return (
    <div className="grid gap-1.5">
      <span id="kpi-view-label" className="text-sm font-medium">
        {t`View`}
      </span>
      <div
        role="group"
        aria-labelledby="kpi-view-label"
        className="inline-flex w-fit gap-1 rounded-lg bg-muted p-1"
      >
        <Link
          to="."
          search={(prev) => ({ ...prev, view: undefined, cursor: undefined })}
          aria-current={view === "list" ? "true" : undefined}
          className={item(view === "list")}
          resetScroll={false}
        >
          <Rows3Icon aria-hidden="true" className="size-4" />
          {t`List`}
        </Link>
        <Link
          to="."
          search={(prev) => ({ ...prev, view: "periods", cursor: undefined })}
          aria-current={view === "periods" ? "true" : undefined}
          className={item(view === "periods")}
          resetScroll={false}
        >
          <TableIcon aria-hidden="true" className="size-4" />
          {t`By period`}
        </Link>
      </div>
    </div>
  );
}

function KpiTable({ divisionId, year }: { divisionId: string; year: number }) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const search = routeApi.useSearch();
  const list = useListSearch();
  const navigate = useNavigate({ from: "/division/kpis" });
  const thisYear = currentYear();
  const query = useDivisionKpis(divisionId, year);
  const filtered = Boolean(search.risk || search.needs_checkin);
  const view = search.view === "periods" ? "periods" : "list";
  const emptyState = filtered ? (
    <EmptyState
      kind="no-results"
      onClearFilters={() => list.clearFilters(["risk", "needs_checkin"])}
    />
  ) : (
    <EmptyState kind="no-data" title={t`No KPIs yet`} />
  );
  return (
    <section
      aria-labelledby="kpis-heading"
      className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4"
    >
      <div className="flex flex-wrap items-center gap-2">
        <h2 id="kpis-heading" className="font-heading text-lg font-semibold">
          {t`KPIs ${year}`}
        </h2>
        <RiskHelp className="md:hidden" />
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <ViewSwitch view={view} />
        <SelectField
          label={t`Year`}
          numeric
          className="w-28"
          value={String(year)}
          options={yearOptions(year).map((y) => ({ value: String(y), label: String(y) }))}
          onChange={(value) => {
            const next = value ? Number(value) : thisYear;
            void navigate({
              search: (prev) => ({
                ...prev,
                year: next === thisYear ? undefined : next,
                cursor: undefined,
              }),
            });
          }}
        />
        <SelectField
          label={t`Risk`}
          className="w-48 max-w-full"
          value={search.risk}
          allLabel={t`All risks`}
          options={riskOptions.map((value) => ({ value, label: i18n._(riskStatusLabels[value]) }))}
          onChange={(value) => list.setFilters({ risk: value })}
        />
        <SelectField
          label={t`Check-in`}
          className="w-48 max-w-full"
          value={search.needs_checkin ? "needed" : undefined}
          allLabel={t`All KPIs`}
          options={[{ value: "needed", label: t`Needs check-in` }]}
          onChange={(value) => list.setFilters({ needs_checkin: value ? true : undefined })}
        />
      </div>
      {view === "periods" ? (
        <DivisionKpiPeriodsTable year={year} query={query} empty={emptyState} />
      ) : (
        <DataTable<KpiWithObjective>
          caption={t`KPIs ${year}`}
          errorTitle={t`KPIs couldn’t be loaded`}
          query={query}
          getRowKey={(row) => row.kpi.id}
          paginationLabel={t`KPI pages`}
          rowClassName="h-16"
          cardSkeletonClassName="h-[10.5rem]"
          columns={[
            {
              id: "name",
              header: t`KPI`,
              rowHeader: true,
              // With "Last check-in" the fixed columns take 38rem: the name keeps 12rem so the
              // table fits the content column at 1280 px without scrolling.
              minWidth: "12rem",
              cell: (row) => <KpiNameCell row={row} />,
            },
            {
              id: "objective",
              header: t`Objective`,
              cell: (row) => <ObjectiveOf row={row} />,
            },
            {
              id: "pic",
              header: t`Person in charge`,
              width: "9.5rem",
              cell: (row) => <KpiPic kpi={row.kpi} />,
            },
            {
              id: "achievement",
              header: t`Achievement`,
              width: "10rem",
              cell: (row) => <KpiScore kpi={row.kpi} />,
            },
            {
              id: "last_checkin",
              header: t`Last check-in`,
              width: "8.5rem",
              cell: (row) => <LastCheckinCell row={row} />,
            },
            {
              id: "risk",
              header: <RiskHeader />,
              // The longest en/id risk label ("Not measured yet") on one line (F-r8-017).
              width: "10rem",
              skeletonWidth: "5rem",
              cell: (row) => <KpiRisk kpi={row.kpi} />,
            },
          ]}
          renderCard={(row) => (
            <div className="grid grid-cols-1 gap-2 rounded-xl border bg-card p-3">
              <KpiNameCell row={row} />
              <span className="text-sm text-muted-foreground">
                <ObjectiveOf row={row} />
              </span>
              <KpiScore kpi={row.kpi} />
              {row.kpi.actual_source_v2 === "checkins" ? (
                <span className="flex flex-wrap items-center gap-x-2 text-sm">
                  <span className="text-muted-foreground">{t`Last check-in`}</span>
                  <LastCheckinCell row={row} />
                </span>
              ) : null}
              <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                <KpiRisk kpi={row.kpi} />
                <span className="min-w-0 text-muted-foreground">
                  {t`Person in charge`} <KpiPic kpi={row.kpi} />
                </span>
              </div>
            </div>
          )}
          empty={emptyState}
        />
      )}
    </section>
  );
}

export function DivisionKpisPage() {
  const search = routeApi.useSearch();
  const access = useObjectiveAccess();
  const choice = useDivisionChoice(search.division);
  const divisionId = choice.divisionId;
  const division = useDivisionDetail(divisionId);
  const divisionArea = useDivisionArea();
  const year = search.year ?? currentYear();
  const kpis = useDivisionKpis(divisionId, year);

  // Same entry rules as the Objectives and Members pages.
  if (divisionArea.to === "/org" && !search.division) return <Navigate to="/org" replace />;
  if (access.ownDivisionIds === null && !search.division)
    return <Navigate to="/division" replace />;

  const switcher = <DivisionSwitcher choice={choice} from="/division/kpis" />;
  if (choice.status === "error" || choice.status === "none" || division.isError)
    return <DivisionPageProblem choice={choice} division={division} switcher={switcher} />;
  // GET /kpis answers 404 for a division the account may not read (same rule as the division):
  // the same "Division not available" page as the division's other pages (IA-9, D-26).
  if (isNotFoundError(kpis.error))
    return <DivisionPageProblem choice={choice} division={kpis} switcher={switcher} />;

  return (
    <DivisionFrame
      division={division.data}
      divisionId={divisionId}
      section="kpis"
      year={search.year}
      switcher={switcher}
    >
      {divisionId ? <KpiTable key={divisionId} divisionId={divisionId} year={year} /> : null}
    </DivisionFrame>
  );
}
