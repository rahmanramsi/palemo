import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
import { getRouteApi, Link, useNavigate } from "@tanstack/react-router";
import { ClockIcon } from "lucide-react";

import { isNotFoundError } from "@/api/client";
import type { KpiWithObjective } from "@/api/generated/model/kpiWithObjective";
import { useActiveDivisionId } from "@/app/active-division";
import { DivisionFrame } from "@/features/objectives/components/division-header";
import {
  KpiLastCheckinTrend,
  KpiName,
  KpiPic,
  KpiRiskMark,
  KpiScore,
} from "@/features/objectives/components/kpi-cells";
import { DivisionPageProblem } from "@/features/objectives/components/division-page";
import { useDivisionKpiList } from "@/features/objectives/kpi-list-queries";
import { useDivisionDetail } from "@/features/objectives/queries";
import { currentYear, yearOptions } from "@/features/objectives/year";
import { EmptyState } from "@/shared/async/empty-state";
import { DataTable } from "@/shared/data-table/data-table";
import { useListSearch } from "@/shared/data-table/use-list-search";
import { ReadingGuide } from "@/features/objectives/components/reading-guide";
import { riskStatusLabels, StatusBadge } from "@/shared/display/status-badge";
import { FilterLabels } from "@/shared/forms/filter-labels";
import { SelectField } from "@/shared/forms/select-field";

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

function useDivisionKpis(divisionId: string | undefined, year: number) {
  const search = routeApi.useSearch();
  return useDivisionKpiList(divisionId, year, {
    limit: search.limit,
    risk: search.risk,
    needsCheckin: search.needs_checkin === true,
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
      <StatusBadge tone="at_risk" icon={ClockIcon}>
        {t`Actual due`}
      </StatusBadge>
    );
  }
  return null;
}

function KpiNameCell({ row }: { row: KpiWithObjective }) {
  return (
    <span className="grid gap-1">
      <KpiName kpi={row.kpi} plain />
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
  if (row.kpi.actual_source_v2 !== "checkins")
    return <span className="text-muted-foreground">–</span>;
  return <KpiLastCheckinTrend kpi={row.kpi} empty={t`No actual`} />;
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
  const emptyState = filtered ? (
    <EmptyState
      kind="no-results"
      onClearFilters={() => list.clearFilters(["risk", "needs_checkin"])}
    />
  ) : (
    <EmptyState kind="no-data" title={t`No KPIs yet`} />
  );
  return (
    <section className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4">
      <FilterLabels hidden>
        <div className="flex flex-wrap items-center gap-3">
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
            options={riskOptions.map((value) => ({
              value,
              label: i18n._(riskStatusLabels[value]),
            }))}
            onChange={(value) => list.setFilters({ risk: value })}
          />
          <SelectField
            label={t`Period actual`}
            className="w-48 max-w-full"
            value={search.needs_checkin ? "needed" : undefined}
            allLabel={t`All KPIs`}
            options={[{ value: "needed", label: t`Needs actual` }]}
            onChange={(value) => list.setFilters({ needs_checkin: value ? true : undefined })}
          />
          <ReadingGuide topics={["achievement", "risk"]} className="ms-auto" />
        </div>
      </FilterLabels>
      <h2 id="kpis-heading" className="sr-only">
        {t`KPIs ${year}`}
      </h2>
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
            header: t`Last actual`,
            width: "8.5rem",
            cell: (row) => <LastCheckinCell row={row} />,
          },
          {
            id: "risk",
            header: t`Risk`,
            width: "10rem",
            skeletonWidth: "5rem",
            cell: (row) => <KpiRiskMark kpi={row.kpi} />,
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
                <span className="text-muted-foreground">{t`Last actual`}</span>
                <LastCheckinCell row={row} />
              </span>
            ) : null}
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <KpiRiskMark kpi={row.kpi} />
              <span className="min-w-0 text-muted-foreground">
                {t`Person in charge`} <KpiPic kpi={row.kpi} />
              </span>
            </div>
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
    >
      <KpiTable key={divisionId} divisionId={divisionId} year={year} />
    </DivisionFrame>
  );
}
