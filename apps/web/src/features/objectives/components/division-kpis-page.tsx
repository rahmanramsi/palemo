import { useLingui } from "@lingui/react/macro";
import { getRouteApi, Link } from "@tanstack/react-router";
import { ClockIcon } from "lucide-react";

import { isNotFoundError } from "@/api/client";
import type { KpiWithObjective } from "@/api/generated/model/kpiWithObjective";
import { useActiveDivisionId } from "@/app/active-division";
import { Button } from "@/components/ui/button";
import { DivisionFrame } from "@/features/objectives/components/division-header";
import {
  KpiLastCheckinTrend,
  KpiName,
  KpiPic,
  KpiScore,
} from "@/features/objectives/components/kpi-cells";
import { DivisionPageProblem } from "@/features/objectives/components/division-page";
import { useDivisionKpiList } from "@/features/objectives/kpi-list-queries";
import { useDivisionDetail } from "@/features/objectives/queries";
import { currentYear } from "@/features/objectives/year";
import { EmptyState } from "@/shared/async/empty-state";
import { DataTable } from "@/shared/data-table/data-table";
import { FilterButton } from "@/shared/data-table/filter-button";
import { useListSearch } from "@/shared/data-table/use-list-search";
import { ReadingGuide } from "@/features/objectives/components/reading-guide";
import { StatusBadge } from "@/shared/display/status-badge";
import { FilterCheckbox } from "@/shared/data-table/filter-checkbox";

const routeApi = getRouteApi("/_app/division/kpis");

const linkClass =
  "line-clamp-2 [overflow-wrap:anywhere] underline-offset-4 hover:underline focus-visible:underline";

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

function useDivisionKpis(divisionId: string | undefined, year: number) {
  const search = routeApi.useSearch();
  return useDivisionKpiList(divisionId, year, {
    limit: search.limit,
    risk: search.risk,
    needsCheckin: search.needs_checkin === true,
    withoutPic: search.without_pic === true,
    cursor: search.cursor,
  });
}

function CheckinFlag({ row }: { row: KpiWithObjective }) {
  const { t } = useLingui();
  if (row.kpi.checkin_overdue) {
    return (
      <StatusBadge tone="late" icon={ClockIcon}>
        {t`Actual overdue`}
      </StatusBadge>
    );
  }
  if (row.kpi.checkin_due) {
    return (
      <StatusBadge tone="warning" icon={ClockIcon}>
        {t`Actual due`}
      </StatusBadge>
    );
  }
  return null;
}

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

function LastCheckinCell({ row }: { row: KpiWithObjective }) {
  const { t } = useLingui();
  if (row.kpi.actual_source !== "checkins") return <span className="text-muted-foreground">–</span>;
  return <KpiLastCheckinTrend kpi={row.kpi} empty={t`No actual`} />;
}

const filterKeys = ["risk", "needs_checkin", "without_pic"] as const;

function KpiFilter() {
  const { t } = useLingui();
  const search = routeApi.useSearch();
  const list = useListSearch();
  const count = filterKeys.filter((key) => search[key]).length;
  return (
    <FilterButton count={count} title={t`Filter KPIs`} align="end">
      <FilterCheckbox
        label={t`Needs actual`}
        checked={search.needs_checkin === true}
        onChange={(needed) => list.setFilters({ needs_checkin: needed ? true : undefined })}
      />
      <FilterCheckbox
        label={t`No person in charge`}
        checked={search.without_pic === true}
        onChange={(none) => list.setFilters({ without_pic: none ? true : undefined })}
      />
      <FilterCheckbox
        label={t`Late`}
        checked={search.risk === "late"}
        onChange={(late) => list.setFilters({ risk: late ? "late" : undefined })}
      />
      <Button
        type="button"
        variant="ghost"
        className="justify-self-start"
        disabled={count === 0}
        focusableWhenDisabled
        onClick={() => list.clearFilters(filterKeys)}
      >
        {t`Clear filters`}
      </Button>
    </FilterButton>
  );
}

function KpiTable({ divisionId, year }: { divisionId: string; year: number }) {
  const { t } = useLingui();
  const search = routeApi.useSearch();
  const list = useListSearch();
  const query = useDivisionKpis(divisionId, year);
  const filtered = Boolean(search.risk || search.needs_checkin || search.without_pic);
  const emptyState = filtered ? (
    <EmptyState kind="no-results" onClearFilters={() => list.clearFilters(filterKeys)} />
  ) : (
    <EmptyState kind="no-data" title={t`No KPIs yet`} />
  );
  return (
    <section
      aria-labelledby="kpis-heading"
      className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3"
    >
      <h2 id="kpis-heading" className="sr-only">
        {t`KPIs ${year}`}
      </h2>
      <DataTable<KpiWithObjective>
        caption={t`KPIs ${year}`}
        errorTitle={t`KPIs couldn’t be loaded`}
        query={query}
        getRowKey={(row) => row.kpi.id}
        paginationLabel={t`KPI pages`}
        cardsBelow="container"
        rowClassName="h-16"
        cardSkeletonClassName="h-[10.5rem]"
        columns={[
          {
            id: "name",
            header: t`KPI`,
            rowHeader: true,
            minWidth: "11rem",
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
            width: "11rem",
            grow: 16,
            cell: (row) => <KpiPic kpi={row.kpi} />,
          },
          {
            id: "achievement",
            header: t`Achievement`,
            width: "8.5rem",
            grow: 14,
            cell: (row) => <KpiScore kpi={row.kpi} />,
          },
          {
            id: "last_checkin",
            header: t`Last actual`,
            width: "11rem",
            grow: 11,
            cell: (row) => <LastCheckinCell row={row} />,
          },
        ]}
        renderCard={(row) => (
          <div className="grid grid-cols-1 gap-2 rounded-lg border bg-card p-3">
            <KpiNameCell row={row} />
            <span className="text-sm text-muted-foreground">
              <ObjectiveOf row={row} />
            </span>
            <KpiScore kpi={row.kpi} />
            {row.kpi.actual_source === "checkins" ? (
              <span className="flex flex-wrap items-center gap-x-2 text-sm">
                <span className="text-muted-foreground">{t`Last actual`}</span>
                <LastCheckinCell row={row} />
              </span>
            ) : null}
            <span className="min-w-0 text-sm text-muted-foreground">
              {t`Person in charge`} <KpiPic kpi={row.kpi} />
            </span>
          </div>
        )}
        empty={emptyState}
      />
    </section>
  );
}

export function DivisionKpisPage() {
  const search = routeApi.useSearch();
  const divisionId = useActiveDivisionId();
  const division = useDivisionDetail(divisionId ?? undefined);
  const year = search.year ?? currentYear();
  const kpis = useDivisionKpis(divisionId ?? undefined, year);

  if (!divisionId || division.isError)
    return <DivisionPageProblem divisionId={divisionId} division={division} />;
  if (isNotFoundError(kpis.error))
    return <DivisionPageProblem divisionId={divisionId} division={kpis} />;

  return (
    <DivisionFrame
      division={division.data}
      divisionId={divisionId}
      section="kpis"
      year={search.year}
      tools={<KpiFilter />}
      help={
        <ReadingGuide topics={year < currentYear() ? ["achievement", "late"] : ["achievement"]} />
      }
    >
      <KpiTable key={divisionId} divisionId={divisionId} year={year} />
    </DivisionFrame>
  );
}
