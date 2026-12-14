// J-V3 weekly workload of one division (GET /dashboard/workload?division_id=&week=): per person the
// tasks done in the week, open tasks due in the week and overdue open tasks. Numbers only, no red
// flags (Q3, UX §7.6). Division and week live in the URL; the picker lists divisions with
// `permissions.can_view_dashboard === true` and defaults to the last one picked here, else one the
// user supervises or belongs to, else the first one (the API decides access). Without /me.permissions.view_dashboard → Forbidden.
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import { getRouteApi, Link } from "@tanstack/react-router";

import type { DashboardWorkloadPerson } from "@/api/generated/model/dashboardWorkloadPerson";
import { Forbidden } from "@/app/access-pages";
import { useSession } from "@/app/session";
import { isoWeekOf } from "@/features/dashboard/calendar";
import {
  DashboardError,
  isPageForbidden,
} from "@/features/dashboard/components/dashboard-controls";
import { StatTile } from "@/features/dashboard/components/stat-tile";
import { WeekPicker } from "@/features/dashboard/components/week-picker";
import { asListQuery } from "@/features/dashboard/list-adapter";
import { useDashboardWorkload } from "@/features/dashboard/queries";
import { EmptyState } from "@/shared/async/empty-state";
import { ErrorState } from "@/shared/async/error-state";
import { PageHeader } from "@/shared/components/page";
import { DataTable } from "@/shared/data-table/data-table";
import { useListSearch } from "@/shared/data-table/use-list-search";
import { useFormat } from "@/shared/lib/format";
import { todayInZone } from "@/shared/lib/org-date";
import { divisionsWhere, useDivisionLookup } from "@/shared/lookups/divisions";
import { DivisionSelectField } from "@/shared/pickers/division-select";

const title = msg`Workload`;
const routeApi = getRouteApi("/_app/workload");

// Last picked division (an id only, no record data; per browser). The API still decides access:
// a remembered division that is no longer offered falls back to the defaults below.
const LAST_DIVISION_KEY = "palemo:workload-division";
function readLastDivision(): string | null {
  try {
    return localStorage.getItem(LAST_DIVISION_KEY);
  } catch {
    return null;
  }
}
function rememberDivision(id: string | undefined) {
  try {
    if (id) localStorage.setItem(LAST_DIVISION_KEY, id);
    else localStorage.removeItem(LAST_DIVISION_KEY);
  } catch {
    // Storage unavailable: the default division applies next time.
  }
}

export function DashboardWorkloadPage() {
  const { t } = useLingui();
  const format = useFormat();
  const search = routeApi.useSearch();
  const list = useListSearch();
  const { me } = useSession();
  // Display only (the API decides): staff have no dashboard, so no picker of zero divisions.
  const allowed = me ? me.permissions.view_dashboard : true;
  const lookup = useDivisionLookup({ enabled: allowed });
  // Only divisions whose dashboard the caller may open (display flag, fail closed; the API decides).
  const options = divisionsWhere(lookup.data?.options ?? [], "can_view_dashboard");
  // Default: the division last picked here (this browser), else one the user supervises or
  // belongs to, else the first by name.
  const remembered = readLastDivision();
  const own = new Set([...(me?.supervised_division_ids ?? []), ...(me?.member_division_ids ?? [])]);
  const defaultId = (
    options.find((d) => d.id === remembered) ??
    options.find((d) => own.has(d.id)) ??
    options[0]
  )?.id;
  const divisionId = search.division_id ?? (lookup.data ? defaultId : undefined);
  const currentWeek = isoWeekOf(todayInZone(format.timeZone));
  const week = search.week ?? currentWeek;
  const query = useDashboardWorkload(allowed ? divisionId : undefined, week);
  const data = query.data;
  // The picker names the division whose numbers are shown: the lookup's name, else the response's.
  const shownName = data?.division.id === divisionId ? data?.division.name : undefined;
  const busy = query.isPlaceholderData;
  const noDivision = lookup.data !== undefined && divisionId === undefined;
  // The lookup failed: without a division from the URL nothing can load, so show the error with
  // retry (not endless skeletons). With one, the numbers still load; the picker names are unknown.
  const lookupFailed = lookup.isError && divisionId === undefined;
  const retryLookup = () => void lookup.refetch();

  const filters = (
    <div className="grid gap-4 md:grid-cols-[minmax(0,18rem)_auto] md:items-end">
      <DivisionSelectField
        label={t`Division`}
        value={divisionId}
        knownLabel={shownName}
        permission="can_view_dashboard"
        // The numbers always belong to one division: no clear button, and an emptied field keeps
        // the shown division instead of leaving another division's numbers under it (F-r3-027).
        required
        onValueChange={(id) => {
          if (id) list.setFilters({ division_id: id });
        }}
      />
      <WeekPicker
        week={week}
        currentWeek={currentWeek}
        onChange={(w) => list.setFilters({ week: w })}
      />
    </div>
  );

  if (!allowed) return <Forbidden embedded />;
  if (isPageForbidden(query.error, data !== undefined))
    return (
      <DashboardError
        error={query.error}
        onRetry={() => void query.refetch()}
        title={t`Workload couldn’t be loaded`}
      />
    );

  const count = (n: number | undefined) => (n === undefined ? undefined : format.number(n));

  return (
    <>
      <PageHeader title={title} />
      <div className="grid gap-6">
        {filters}
        {lookup.isError && !lookupFailed ? (
          <ErrorState
            error={lookup.error}
            onRetry={retryLookup}
            title={t`Division choices couldn’t be loaded`}
            className="justify-items-start py-3 text-left"
          />
        ) : null}
        {lookupFailed ? (
          <DashboardError
            error={lookup.error}
            onRetry={retryLookup}
            title={t`Divisions couldn’t be loaded`}
          />
        ) : noDivision ? (
          <EmptyState title={t`No divisions to show`} />
        ) : query.error && !data ? (
          <DashboardError
            error={query.error}
            onRetry={() => void query.refetch()}
            title={t`Workload couldn’t be loaded`}
          />
        ) : (
          <>
            {/* Same names as the per-person columns (W-15): one metric, one label; the week is the
                filter's, the exact rule is in each tile's help. */}
            <div aria-busy={busy || undefined} className="grid grid-cols-3 gap-2 sm:gap-3">
              <StatTile
                compactOnPhone
                label={t`Done`}
                value={count(data?.totals.done)}
                help={t`Tasks completed this week`}
                busy={busy}
              />
              <StatTile
                compactOnPhone
                label={t`Open`}
                value={count(data?.totals.open)}
                help={t`Open tasks due this week`}
                busy={busy}
              />
              <StatTile
                compactOnPhone
                label={t`Overdue`}
                value={count(data?.totals.overdue)}
                // The API's window: open now, due before today and not after the week's Sunday (for
                // the current week that is every overdue task).
                help={
                  week === currentWeek
                    ? t`Open tasks with a due date before today`
                    : t`Open tasks with a due date up to the end of the selected week`
                }
                busy={busy}
              />
            </div>
            {data?.truncated ? (
              <p role="note" className="text-sm text-muted-foreground">
                {t`Showing first 500 people · Totals include everyone`}
              </p>
            ) : null}
            <DataTable<DashboardWorkloadPerson>
              caption={t`Workload per person`}
              errorTitle={t`Workload couldn’t be loaded`}
              query={asListQuery(query, (d) => d.people)}
              getRowKey={(p) => p.user.id}
              skeletonRows={6}
              rowClassName="h-12"
              cardSkeletonClassName="h-[5.5rem]"
              columns={[
                {
                  id: "person",
                  header: t`Person`,
                  rowHeader: true,
                  className: "max-w-72 [overflow-wrap:anywhere]",
                  cell: (p) => p.user.name,
                },
                { id: "done", header: t`Done`, align: "end", cell: (p) => format.number(p.done) },
                { id: "open", header: t`Open`, align: "end", cell: (p) => format.number(p.open) },
                {
                  id: "overdue",
                  header: t`Overdue`,
                  align: "end",
                  cell: (p) => format.number(p.overdue),
                },
              ]}
              renderCard={(p) => <PersonCard person={p} />}
              empty={
                <EmptyState
                  title={t`No one to show this week`}
                  action={
                    divisionId ? (
                      <Link
                        to="/overview"
                        search={{ division: divisionId }}
                        className="text-sm underline underline-offset-4"
                      >
                        {t`Go to division overview`}
                      </Link>
                    ) : undefined
                  }
                />
              }
            />
          </>
        )}
      </div>
    </>
  );
}

function PersonCard({ person }: { person: DashboardWorkloadPerson }) {
  const { t } = useLingui();
  const format = useFormat();
  const cells = [
    { key: "done", label: t`Done`, value: person.done },
    { key: "open", label: t`Open`, value: person.open },
    { key: "overdue", label: t`Overdue`, value: person.overdue },
  ];
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-2 rounded-xl border bg-card p-3 [overflow-wrap:anywhere]">
      <span className="font-medium [overflow-wrap:anywhere]">{person.user.name}</span>
      <dl className="grid grid-cols-3 gap-2 text-sm">
        {cells.map((c) => (
          <div key={c.key} className="grid gap-0.5">
            <dt className="text-muted-foreground">{c.label}</dt>
            <dd className="font-numeric text-base font-semibold tabular-nums">
              {format.number(c.value)}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
