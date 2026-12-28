import { useLingui } from "@lingui/react/macro";
import { getRouteApi, Link } from "@tanstack/react-router";
import { Suspense, useRef } from "react";

import { useListDivisions } from "@/api/generated/endpoints/organization/organization";
import type { DashboardWorkloadPerson } from "@/api/generated/model/dashboardWorkloadPerson";
import type { DivisionList } from "@/api/generated/model/divisionList";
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
import { canOpenWorkload, pickWorkloadDivision } from "@/features/dashboard/workload-division";
import { useDashboardWorkload } from "@/features/dashboard/queries";
import { EmptyState } from "@/shared/async/empty-state";
import { ErrorState } from "@/shared/async/error-state";
import { PageFrame } from "@/shared/components/page-frame";
import { DataTable } from "@/shared/data-table/data-table";
import { useListSearch } from "@/shared/data-table/use-list-search";
import { FilterLabels } from "@/shared/forms/filter-labels";
import { useFormat } from "@/shared/lib/format";
import { todayInZone } from "@/shared/lib/org-date";
import { divisionsWhere, LOOKUP_LIMIT, useDivisionLookup } from "@/shared/lookups/divisions";
import { DivisionSelectField } from "@/shared/pickers/division-select";
import { lazyWithRetry } from "@/shared/lib/lazy";
import { useMediaQuery } from "@/shared/overlays/use-media-query";
import { useMountAfterFirstOpen, useOverlayParam } from "@/shared/overlays/use-overlay-param";

const PersonTasksSheet = lazyWithRetry(
  () => import("@/features/dashboard/components/workload-person-tasks"),
);

const CHOICES_IN_BAR_QUERY = "(min-width: 64rem)";
const routeApi = getRouteApi("/_app/workload");

const lastDivisionKey = (userId: string) => `palemo:workload-division:${userId}`;
function readLastDivision(userId: string | undefined): string | null {
  if (!userId) return null;
  try {
    return localStorage.getItem(lastDivisionKey(userId));
  } catch {
    return null;
  }
}
function rememberDivision(userId: string | undefined, divisionId: string) {
  if (!userId) return;
  try {
    localStorage.setItem(lastDivisionKey(userId), divisionId);
  } catch {}
}

const MEMBER_COUNTS_STALE_MS = 5 * 60_000;
const selectMemberCounts = (page: DivisionList) =>
  new Map(page.items.map((d) => [d.id, d.member_count]));

export function DashboardWorkloadPage() {
  const { t } = useLingui();
  const format = useFormat();
  const search = routeApi.useSearch();
  const list = useListSearch();
  const { me } = useSession();
  const choicesInBar = useMediaQuery(CHOICES_IN_BAR_QUERY);
  const allowed = me ? canOpenWorkload(me) : true;
  const lookup = useDivisionLookup({ enabled: allowed });
  const options = divisionsWhere(lookup.data?.options ?? [], "can_view_dashboard");
  const userId = me?.user.id;
  const remembered = readLastDivision(userId);
  const memberships = me?.memberships ?? [];
  const ownInPriority = [
    me?.active_division_id,
    ...memberships.filter((m) => m.role === "supervisor").map((m) => m.division_id),
    ...memberships.map((m) => m.division_id),
  ];
  const memberCounts = useListDivisions(
    { limit: LOOKUP_LIMIT },
    { query: { enabled: allowed, staleTime: MEMBER_COUNTS_STALE_MS, select: selectMemberCounts } },
  ).data;
  const defaultId = pickWorkloadDivision({
    options,
    remembered,
    own: ownInPriority,
    memberCounts,
  });
  const divisionId = search.division_id ?? (lookup.data ? defaultId : undefined);
  const currentWeek = isoWeekOf(todayInZone(format.timeZone));
  const week = search.week ?? currentWeek;
  const query = useDashboardWorkload(allowed ? divisionId : undefined, week);
  const data = query.data;
  const shownName = data?.division.id === divisionId ? data?.division.name : undefined;
  const busy = query.isPlaceholderData;
  const noDivision = lookup.data !== undefined && divisionId === undefined;
  const lookupFailed = lookup.isError && divisionId === undefined;
  const retryLookup = () => void lookup.refetch();
  const personSheet = useOverlayParam("person");
  const personSheetMounted = useMountAfterFirstOpen(personSheet.isOpen);
  const openedFrom = useRef<HTMLElement | null>(null);
  const openPerson = (id: string, trigger: HTMLElement) => {
    openedFrom.current = trigger;
    personSheet.open(id);
  };
  const sheetPerson = personSheet.value
    ? {
        id: personSheet.value,
        name: data?.people.find((p) => p.user.id === personSheet.value)?.user.name,
      }
    : undefined;

  const divisionField = (
    <DivisionSelectField
      label={t`Division`}
      value={divisionId}
      knownLabel={shownName}
      permission="can_view_dashboard"
      required
      {...(choicesInBar ? { className: "w-44 xl:w-64" } : {})}
      onValueChange={(id) => {
        if (!id) return;
        rememberDivision(userId, id);
        list.setFilters({ division_id: id });
      }}
    />
  );
  const weekPicker = (
    <WeekPicker
      week={week}
      currentWeek={currentWeek}
      onChange={(w) => list.setFilters({ week: w })}
    />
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

  const personSheetElement = personSheetMounted ? (
    <Suspense fallback={null}>
      <PersonTasksSheet
        open={personSheet.isOpen}
        onClose={personSheet.close}
        finalFocus={openedFrom}
        divisionId={divisionId}
        divisionName={shownName}
        person={sheetPerson}
      />
    </Suspense>
  ) : null;

  return (
    <PageFrame
      title={t`Workload`}
      controls={
        choicesInBar ? (
          <FilterLabels hidden>
            {weekPicker}
            {divisionField}
          </FilterLabels>
        ) : null
      }
      after={personSheetElement}
    >
      {choicesInBar ? null : (
        <FilterLabels hidden>
          <div className="grid gap-3 md:grid-cols-[minmax(0,18rem)_auto] md:items-center md:justify-between">
            {divisionField}
            {weekPicker}
          </div>
        </FilterLabels>
      )}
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
          <div aria-busy={busy || undefined} className="grid grid-cols-3 gap-2 sm:gap-3">
            <StatTile compactOnPhone label={t`Done`} value={count(data?.totals.done)} busy={busy} />
            <StatTile
              compactOnPhone
              label={t`Due this week`}
              value={count(data?.totals.open)}
              busy={busy}
            />
            <StatTile
              compactOnPhone
              label={t`Overdue`}
              value={count(data?.totals.overdue)}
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
                minWidth: "14rem",
                skeletonWidth: "12rem",
                cell: (p) => <PersonButton person={p} onOpen={openPerson} />,
              },
              {
                id: "done",
                header: t`Done`,
                align: "end",
                width: "7rem",
                grow: 18,
                cell: (p) => format.number(p.done),
              },
              {
                id: "open",
                header: t`Due this week`,
                align: "end",
                width: "8rem",
                grow: 18,
                cell: (p) => format.number(p.open),
              },
              {
                id: "overdue",
                header: t`Overdue`,
                align: "end",
                width: "8rem",
                grow: 18,
                cell: (p) => format.number(p.overdue),
              },
            ]}
            renderCard={(p) => <PersonCard person={p} onOpen={openPerson} />}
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
    </PageFrame>
  );
}

function PersonButton({
  person,
  onOpen,
}: {
  person: DashboardWorkloadPerson;
  onOpen: (id: string, trigger: HTMLElement) => void;
}) {
  const { t } = useLingui();
  return (
    <button
      type="button"
      className="text-left font-medium [overflow-wrap:anywhere] underline decoration-muted-foreground/50 underline-offset-4 outline-none hover:decoration-foreground focus-visible:rounded-sm focus-visible:ring-[3px] focus-visible:ring-ring/50 pointer-coarse:min-h-11"
      onClick={(e) => onOpen(person.user.id, e.currentTarget)}
    >
      {person.user.name}
      <span className="sr-only">{t`, open tasks`}</span>
    </button>
  );
}

function PersonCard({
  person,
  onOpen,
}: {
  person: DashboardWorkloadPerson;
  onOpen: (id: string, trigger: HTMLElement) => void;
}) {
  const { t } = useLingui();
  const format = useFormat();
  const cells = [
    { key: "done", label: t`Done`, value: person.done },
    { key: "open", label: t`Due this week`, value: person.open },
    { key: "overdue", label: t`Overdue`, value: person.overdue },
  ];
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-2 rounded-xl border bg-card p-3 [overflow-wrap:anywhere]">
      <span className="w-fit max-w-full">
        <PersonButton person={person} onOpen={onOpen} />
      </span>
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
