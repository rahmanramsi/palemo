import { useLingui } from "@lingui/react/macro";
import { getRouteApi, Link } from "@tanstack/react-router";
import { Suspense, useRef, useState } from "react";

import { useListDivisions } from "@/api/generated/endpoints/organization/organization";
import type { DashboardWorkload } from "@/api/generated/model/dashboardWorkload";
import type { DivisionList } from "@/api/generated/model/divisionList";
import type { UserSummary } from "@/api/generated/model/userSummary";
import type { WorkloadCounts } from "@/api/generated/model/workloadCounts";
import { Forbidden } from "@/app/access-pages";
import { useSession } from "@/app/session";
import { isoWeekOf } from "@/features/dashboard/calendar";
import {
  DashboardError,
  isPageForbidden,
} from "@/features/dashboard/components/dashboard-controls";
import { PersonName } from "@/features/dashboard/components/person-name";
import { WeekPicker } from "@/features/dashboard/components/week-picker";
import { asListQuery } from "@/features/dashboard/list-adapter";
import { canOpenWorkload, pickWorkloadDivision } from "@/features/dashboard/workload-division";
import { useDashboardWorkload } from "@/features/dashboard/queries";
import {
  workloadView,
  type PersonLoad,
  type WorkloadView,
} from "@/features/dashboard/workload-load";
import { EmptyState } from "@/shared/async/empty-state";
import { ErrorState } from "@/shared/async/error-state";
import { PageFrame } from "@/shared/components/page-frame";
import { useDivisionMembers, type DivisionMembers } from "@/shared/lookups/division-members";
import { DataTable } from "@/shared/data-table/data-table";
import { useListSearch } from "@/shared/data-table/use-list-search";
import { FilterLabels } from "@/shared/forms/filter-labels";
import { SkeletonText } from "@/shared/async/skeletons";
import { HelpPopover } from "@/shared/display/help-popover";
import { useFormat } from "@/shared/lib/format";
import { todayInZone } from "@/shared/lib/org-date";
import { divisionsWhere, LOOKUP_LIMIT, useDivisionLookup } from "@/shared/lookups/divisions";
import { DivisionSelectField } from "@/shared/pickers/division-select";
import { lazyWithRetry } from "@/shared/lib/lazy";
import { cn } from "@/shared/lib/utils";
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

const noMembers: readonly UserSummary[] = [];

function useSettledView(
  workload: DashboardWorkload | undefined,
  members: { data: DivisionMembers | undefined; isError: boolean },
): WorkloadView | null {
  const [shown, setShown] = useState<WorkloadView | null>(null);
  const known = members.data?.divisionId === workload?.division.id ? members.data?.members : null;
  const matching = known ?? (members.isError ? noMembers : null);
  if (workload && matching && (shown?.workload !== workload || shown.members !== matching)) {
    const next = workloadView(workload, matching);
    setShown(next);
    return next;
  }
  return shown;
}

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
  const members = useDivisionMembers(allowed ? divisionId : undefined);
  const view = useSettledView(data, members);
  const shownName = data?.division.id === divisionId ? data?.division.name : undefined;
  const busy = query.isPlaceholderData || (view !== null && view.workload !== data);
  const noDivision = lookup.data !== undefined && divisionId === undefined;
  const lookupFailed = lookup.isError && divisionId === undefined;
  const retryLookup = () => void lookup.refetch();
  const personSheet = useOverlayParam("person");
  const personSheetMounted = useMountAfterFirstOpen(personSheet.isOpen);
  const openedFrom = useRef<HTMLElement | null>(null);
  const rememberOpener = (trigger: HTMLElement) => {
    openedFrom.current = trigger;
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

  const personSheetElement = personSheetMounted ? (
    <Suspense fallback={null}>
      <PersonTasksSheet
        open={personSheet.isOpen}
        onClose={personSheet.close}
        finalFocus={openedFrom}
        divisionId={divisionId}
        divisionName={shownName}
        person={sheetPerson}
        members={
          members.data && members.data.divisionId === divisionId ? members.data.members : noMembers
        }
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
          <div className="grid grid-cols-[minmax(0,1fr)] gap-3 md:grid-cols-[minmax(0,18rem)_auto] md:items-center md:justify-between">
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
        <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
          <div className="flex min-h-8 flex-wrap items-center justify-between gap-x-6 gap-y-1">
            <Totals
              counts={view?.workload.totals}
              overdueHelp={
                week === currentWeek
                  ? t`Open tasks with a due date before today`
                  : t`Open tasks with a due date up to the end of the selected week`
              }
              busy={busy}
            />
            <MedianMark value={view ? view.median : undefined} />
          </div>
          {members.isError && !members.data ? (
            <ErrorState
              error={members.error}
              onRetry={() => void members.refetch()}
              title={t`Open tasks couldn’t be loaded`}
              className="justify-items-start py-3 text-left"
            />
          ) : null}
          {view?.workload.truncated ? (
            <p role="note" className="text-sm text-muted-foreground">
              {t`Showing first 500 people · Totals include everyone`}
            </p>
          ) : null}
          <DataTable<PersonLoad>
            caption={t`Workload per person`}
            errorTitle={t`Workload couldn’t be loaded`}
            query={asListQuery(
              {
                ...query,
                data: view ?? undefined,
                isPending: view === null,
                isPlaceholderData: busy,
              },
              (v) => v.people,
            )}
            getRowKey={(p) => p.user.id}
            skeletonRows={6}
            rowClassName="h-13"
            cardSkeletonClassName="h-[7.75rem]"
            columns={[
              {
                id: "person",
                header: t`Person`,
                rowHeader: true,
                minWidth: "13rem",
                skeletonWidth: "12rem",
                cell: (p) => <PersonLink person={p} onOpen={rememberOpener} />,
              },
              {
                id: "open-tasks",
                header: t`Open tasks`,
                width: "10rem",
                grow: 28,
                cell: (p) => <OpenTasks person={p} view={view} />,
              },
              {
                id: "done",
                header: t`Done`,
                align: "end",
                width: "6rem",
                grow: 12,
                cell: (p) => format.number(p.done),
              },
              {
                id: "open",
                header: t`Due this week`,
                align: "end",
                width: "8rem",
                grow: 16,
                cell: (p) => format.number(p.open),
              },
              {
                id: "overdue",
                header: t`Overdue`,
                align: "end",
                width: "7rem",
                grow: 13,
                cell: (p) => <OverdueCount value={p.overdue} />,
              },
            ]}
            renderCard={(p) => <PersonCard person={p} view={view} onOpen={rememberOpener} />}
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
        </div>
      )}
    </PageFrame>
  );
}

function Totals({
  counts,
  overdueHelp,
  busy,
}: {
  counts: WorkloadCounts | undefined;
  overdueHelp: string;
  busy: boolean;
}) {
  const { t } = useLingui();
  const format = useFormat();
  const facts = [
    { id: "done", label: t`Done`, value: counts?.done },
    { id: "open", label: t`Due this week`, value: counts?.open },
    { id: "overdue", label: t`Overdue`, value: counts?.overdue, help: overdueHelp },
  ];
  return (
    <dl
      aria-busy={busy || undefined}
      className={cn(
        "flex flex-wrap items-center gap-x-5 gap-y-1 text-sm transition-opacity",
        busy && "opacity-60",
      )}
    >
      {facts.map((fact) => (
        <div key={fact.id} className="flex min-h-6 items-center gap-1.5">
          <dt className="flex items-center gap-0.5 text-muted-foreground">
            {fact.label}
            {fact.help ? <HelpPopover label={fact.label}>{fact.help}</HelpPopover> : null}
          </dt>
          <dd className="min-w-[2ch] font-numeric font-medium tabular-nums">
            {fact.value === undefined ? (
              <SkeletonText width="2ch" className="h-4" />
            ) : (
              format.number(fact.value)
            )}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function MedianMark({ value }: { value: number | null | undefined }) {
  const { t } = useLingui();
  const format = useFormat();
  if (value === null) return null;
  return (
    <div className="flex items-center gap-1.5 text-sm text-muted-foreground">
      <span aria-hidden="true" className="h-3.5 w-0.5 rounded-full bg-foreground" />
      {t`Median open tasks`}
      <span className="font-numeric font-medium text-foreground tabular-nums">
        {value === undefined ? <SkeletonText width="2ch" className="h-4" /> : format.number(value)}
      </span>
    </div>
  );
}

function OpenTasks({ person, view }: { person: PersonLoad; view: WorkloadView | null }) {
  const format = useFormat();
  const { openTasks } = person;
  if (openTasks === null || !view) return <span className="text-muted-foreground">–</span>;
  const share = (value: number) => (value / view.most) * 100;
  return (
    <span className="flex items-center gap-3">
      <span aria-hidden="true" className="relative h-1.5 min-w-6 flex-1">
        <span className="absolute inset-0 overflow-hidden rounded-full bg-muted forced-colors:border">
          <span
            className="absolute inset-0 origin-left bg-mark forced-colors:bg-[CanvasText]"
            style={{ transform: `scaleX(${share(openTasks) / 100})` }}
          />
        </span>
        {view.median === null ? null : (
          <span
            className="absolute -inset-y-1 w-0.5 -translate-x-1/2 rounded-full bg-foreground ring-2 ring-card"
            style={{ insetInlineStart: `${share(view.median)}%` }}
          />
        )}
      </span>
      <span className="min-w-[3ch] shrink-0 text-end font-numeric font-medium tabular-nums">
        {format.number(openTasks)}
      </span>
    </span>
  );
}

function OverdueCount({ value }: { value: number }) {
  const format = useFormat();
  return <span className={cn(value > 0 && "font-medium")}>{format.number(value)}</span>;
}

function PersonLink({
  person,
  onOpen,
}: {
  person: PersonLoad;
  onOpen: (trigger: HTMLElement) => void;
}) {
  const { t } = useLingui();
  return (
    <Link
      from="/workload"
      to="."
      search={(prev) => ({ ...prev, person: person.user.id })}
      state={(prev) => ({ ...prev, palemoOverlay: "person" })}
      resetScroll={false}
      onClick={(e) => onOpen(e.currentTarget)}
      className="inline-flex max-w-full items-center rounded-sm font-medium underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring pointer-coarse:min-h-11"
    >
      <PersonName name={person.user.name} />
      <span className="sr-only">{t`, open tasks`}</span>
    </Link>
  );
}

function PersonCard({
  person,
  view,
  onOpen,
}: {
  person: PersonLoad;
  view: WorkloadView | null;
  onOpen: (trigger: HTMLElement) => void;
}) {
  const { t } = useLingui();
  const format = useFormat();
  const cells = [
    { key: "done", label: t`Done`, value: format.number(person.done) },
    { key: "open", label: t`Due this week`, value: format.number(person.open) },
    { key: "overdue", label: t`Overdue`, value: <OverdueCount value={person.overdue} /> },
  ];
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-2 rounded-xl border bg-card p-3 text-sm">
      <span className="min-w-0">
        <PersonLink person={person} onOpen={onOpen} />
      </span>
      <span className="sr-only">{t`Open tasks`}</span>
      <OpenTasks person={person} view={view} />
      <dl className="flex flex-wrap justify-between gap-x-6 gap-y-1">
        {cells.map((c) => (
          <div key={c.key} className="grid gap-0.5">
            <dt className="text-muted-foreground">{c.label}</dt>
            <dd className="font-numeric font-medium tabular-nums">{c.value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
