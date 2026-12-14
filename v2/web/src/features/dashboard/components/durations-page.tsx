// J-M4 project durations per type (GET /dashboard/durations?project_type=&division_id=&from=&to=):
// completed projects grouped by type with average/median/shortest/longest duration, average
// planned duration and the on-time count. Days are shown whole (W-10, F-r4-062: one precision per
// column) and a range with equal ends shows one value. A table is clearer than a chart here.
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import { getRouteApi } from "@tanstack/react-router";
import type { ReactNode } from "react";

import type { DashboardDurationGroup } from "@/api/generated/model/dashboardDurationGroup";
import {
  DashboardError,
  isPageForbidden,
  useThisYear,
} from "@/features/dashboard/components/dashboard-controls";
import { DurationsFilters } from "@/features/dashboard/components/durations-filters";
import { asListQuery } from "@/features/dashboard/list-adapter";
import { useDashboardDurations } from "@/features/dashboard/queries";
import { EmptyState } from "@/shared/async/empty-state";
import { PageHeader } from "@/shared/components/page";
import { DataTable } from "@/shared/data-table/data-table";
import { useListSearch } from "@/shared/data-table/use-list-search";
import { HelpPopover } from "@/shared/display/help-popover";
import { useFormat } from "@/shared/lib/format";
import { daysBetween, todayInZone } from "@/shared/lib/org-date";

const title = msg`Project durations`;
const routeApi = getRouteApi("/_app/project-durations");
/** Contract: the range may span at most 1830 days. */
const MAX_RANGE_DAYS = 1830;

export function DashboardDurationsPage() {
  const { t } = useLingui();
  const format = useFormat();
  const search = routeApi.useSearch();
  const list = useListSearch();
  const thisYear = useThisYear();
  const defaultFrom = `${thisYear}-01-01`;
  const defaultTo = todayInZone(format.timeZone);
  const from = search.from ?? defaultFrom;
  const to = search.to ?? defaultTo;
  const span = daysBetween(from, to);
  const rangeError =
    span < 0
      ? t`Enter an end date on or after the start date`
      : span > MAX_RANGE_DAYS
        ? t`Choose a range of at most 5 years`
        : undefined;

  const query = useDashboardDurations(search, rangeError === undefined);
  const data = query.data;
  if (isPageForbidden(query.error, data !== undefined))
    return (
      <DashboardError
        error={query.error}
        onRetry={() => void query.refetch()}
        title={t`Project durations couldn’t be loaded`}
      />
    );
  const hasFilters = Boolean(search.project_type || search.division_id || search.from || search.to);
  const days = (n: number) => formatDays(format, n);
  const typeName = (g: DashboardDurationGroup) =>
    g.project_type ?? <span className="text-muted-foreground italic">{t`No type`}</span>;
  const onTime = (g: DashboardDurationGroup) => {
    const n = format.number(g.on_time_count);
    const total = format.number(g.project_count);
    return t`${n} of ${total}`;
  };
  const range = (g: DashboardDurationGroup) => {
    const shortest = days(g.min_days);
    const longest = days(g.max_days);
    return shortest === longest ? shortest : t`${shortest} to ${longest}`;
  };

  return (
    <>
      <PageHeader title={title} />
      <div className="grid gap-4">
        <DurationsFilters
          projectType={search.project_type}
          divisionId={search.division_id}
          from={from}
          to={to}
          defaultFrom={defaultFrom}
          defaultTo={defaultTo}
          rangeError={rangeError}
        />
        {data?.truncated ? (
          <p role="note" className="text-sm text-muted-foreground">
            {t`Showing the 200 types with most projects`}
          </p>
        ) : null}
        {rangeError ? null : query.error && !data ? (
          <DashboardError
            error={query.error}
            onRetry={() => void query.refetch()}
            title={t`Project durations couldn’t be loaded`}
          />
        ) : (
          <DataTable<DashboardDurationGroup>
            caption={t`Project durations per type`}
            errorTitle={t`Project durations couldn’t be loaded`}
            query={asListQuery(query, (d) => d.groups)}
            getRowKey={(g) => g.project_type ?? "\u0000none"}
            skeletonRows={5}
            rowClassName="h-12"
            cardSkeletonClassName="h-[8.5rem]"
            stickyFirstColumn
            columns={[
              {
                id: "type",
                header: t`Project type`,
                rowHeader: true,
                className: "max-w-60 [overflow-wrap:anywhere]",
                cell: typeName,
              },
              {
                id: "count",
                header: t`Projects`,
                align: "end",
                cell: (g) => format.number(g.project_count),
              },
              {
                id: "average",
                // The definition sits on the first duration column, not as a free label above the
                // table (W-5, IA-26, F-r6-015); the cards repeat it on the same value.
                header: (
                  <span className="inline-flex items-center gap-1">
                    {t`Average (days)`}
                    <DurationHelp />
                  </span>
                ),
                align: "end",
                cell: (g) => days(g.average_days),
              },
              {
                id: "median",
                header: t`Median (days)`,
                align: "end",
                cell: (g) => days(g.median_days),
              },
              // Shortest and longest in one column, so the table fits at 1280 px (W-6).
              {
                id: "range",
                header: t`Shortest to longest (days)`,
                align: "end",
                className: "whitespace-nowrap",
                cell: range,
              },
              {
                id: "planned",
                header: t`Planned (days)`,
                align: "end",
                cell: (g) => days(g.average_planned_days),
              },
              { id: "on_time", header: t`On time`, align: "end", cell: onTime },
            ]}
            renderCard={(g) => <DurationCard group={g} typeName={typeName(g)} onTime={onTime(g)} />}
            empty={
              hasFilters ? (
                <EmptyState
                  kind="no-results"
                  onClearFilters={() =>
                    list.clearFilters(["project_type", "division_id", "from", "to"])
                  }
                />
              ) : (
                <EmptyState title={t`No completed projects in this period`} />
              )
            }
          />
        )}
      </div>
    </>
  );
}

/** Whole days (W-10): the API's 1-decimal averages add no decision value on this screen. */
function formatDays(format: ReturnType<typeof useFormat>, value: number) {
  return format.number(value, { maximumFractionDigits: 0 });
}

/** "?" with the duration rule (W-5): next to the first duration value it explains. */
function DurationHelp({ className }: { className?: string }) {
  const { t } = useLingui();
  return (
    <HelpPopover label={t`Duration`} {...(className ? { className } : {})}>
      {t`Days from the start date to completion`}
    </HelpPopover>
  );
}

function DurationCard({
  group,
  typeName,
  onTime,
}: {
  group: DashboardDurationGroup;
  typeName: ReactNode;
  onTime: string;
}) {
  const { t } = useLingui();
  const format = useFormat();
  const shortest = formatDays(format, group.min_days);
  const longest = formatDays(format, group.max_days);
  const cells = [
    { key: "count", label: t`Projects`, value: format.number(group.project_count) },
    {
      key: "average",
      label: (
        <>
          {t`Average (days)`} <DurationHelp className="-my-1 align-middle" />
        </>
      ),
      value: formatDays(format, group.average_days),
    },
    { key: "median", label: t`Median (days)`, value: formatDays(format, group.median_days) },
    {
      key: "planned",
      label: t`Planned (days)`,
      value: formatDays(format, group.average_planned_days),
    },
    {
      key: "range",
      label: t`Shortest to longest (days)`,
      value: shortest === longest ? shortest : t`${shortest} to ${longest}`,
    },
    { key: "on_time", label: t`On time`, value: onTime },
  ];
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-2 rounded-xl border bg-card p-3 [overflow-wrap:anywhere]">
      <span className="font-medium [overflow-wrap:anywhere]">{typeName}</span>
      <dl className="grid grid-cols-3 gap-2 text-sm">
        {cells.map((c) => (
          // Labels wrap (never cut off); values sit on the bottom line so they stay aligned.
          <div key={c.key} className="flex min-w-0 flex-col justify-between gap-0.5">
            <dt className="leading-tight text-pretty text-muted-foreground">{c.label}</dt>
            <dd className="font-numeric font-semibold tabular-nums">{c.value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
