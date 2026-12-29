import { useLingui } from "@lingui/react/macro";
import { getRouteApi, Link } from "@tanstack/react-router";
import { ClockIcon } from "lucide-react";

import { isNotFoundError } from "@/api/client";
import type { KpiWithObjective } from "@/api/generated/model/kpiWithObjective";
import { useActiveDivisionId } from "@/app/active-division";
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
import { ListToolbar } from "@/shared/data-table/list-toolbar";
import { useListSearch } from "@/shared/data-table/use-list-search";
import { ReadingGuide } from "@/features/objectives/components/reading-guide";
import { StatusBadge } from "@/shared/display/status-badge";
import { FilterCheckbox } from "@/shared/data-table/filter-checkbox";
import { SelectField } from "@/shared/forms/select-field";

const routeApi = getRouteApi("/_app/division/kpis");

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

function KpiTable({ divisionId, year }: { divisionId: string; year: number }) {
  const { t } = useLingui();
  const search = routeApi.useSearch();
  const list = useListSearch();
  const query = useDivisionKpis(divisionId, year);
  const filtered = Boolean(search.risk || search.needs_checkin || search.without_pic);
  const emptyState = filtered ? (
    <EmptyState
      kind="no-results"
      onClearFilters={() => list.clearFilters(["risk", "needs_checkin", "without_pic"])}
    />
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
      <ListToolbar
        label={t`Filter KPIs`}
        help={
          <ReadingGuide topics={year < currentYear() ? ["achievement", "late"] : ["achievement"]} />
        }
        filter={{
          title: t`Filter KPIs`,
          chips: [
            ...(search.risk ? [{ key: "risk", value: t`Late` }] : []),
            ...(search.needs_checkin
              ? [{ key: "needs_checkin", name: t`Period actual`, value: t`Needs actual` }]
              : []),
            ...(search.without_pic
              ? [{ key: "without_pic", name: t`Person in charge`, value: t`None` }]
              : []),
          ],
          fields: (
            <>
              <SelectField
                label={t`Period actual`}
                value={search.needs_checkin ? "needed" : undefined}
                allLabel={t`All KPIs`}
                options={[{ value: "needed", label: t`Needs actual` }]}
                onChange={(value) => list.setFilters({ needs_checkin: value ? true : undefined })}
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
            </>
          ),
        }}
      />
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
            grow: 12,
            cell: (row) => <KpiPic kpi={row.kpi} />,
          },
          {
            id: "achievement",
            header: t`Achievement`,
            width: "10rem",
            grow: 15,
            cell: (row) => <KpiScore kpi={row.kpi} />,
          },
          {
            id: "last_checkin",
            header: t`Last actual`,
            width: "8.5rem",
            grow: 11,
            cell: (row) => <LastCheckinCell row={row} />,
          },
        ]}
        renderCard={(row) => (
          <div className="grid grid-cols-1 gap-2 rounded-xl border bg-card p-3">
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
    >
      <KpiTable key={divisionId} divisionId={divisionId} year={year} />
    </DivisionFrame>
  );
}
