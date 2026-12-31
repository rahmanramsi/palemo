import { useLingui } from "@lingui/react/macro";
import { useQueryClient } from "@tanstack/react-query";
import { getRouteApi, useNavigate } from "@tanstack/react-router";
import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from "react";

import { getGetKpiQueryOptions } from "@/api/generated/endpoints/kpis/kpis";
import type { Kpi } from "@/api/generated/model/kpi";
import type { KpiWithObjective } from "@/api/generated/model/kpiWithObjective";
import { NotFound } from "@/app/access-pages";
import { useActiveDivisionId } from "@/app/active-division";
import { claimNavigationFocus } from "@/app/shell/navigation-focus";
import { setRecordOpener } from "@/app/shell/open-record";
import { focusAfterDialog, guardSwitch, whenSwitchAllowed } from "@/app/shell/switch-guard";
import { useRoleHasArea } from "@/app/shell/use-page-title";
import { useThisYear, YearSelect } from "@/features/dashboard/components/dashboard-controls";
import { DueRow, OtherRow } from "@/features/my-kpis/components/entry-rows";
import { EntrySaveBar } from "@/features/my-kpis/components/entry-save-bar";
import { ScoreSummary } from "@/features/my-kpis/components/score-summary";
import { canFill, withoutDueRow } from "@/features/my-kpis/entry-state";
import { useDueKpis, useOtherKpis } from "@/features/my-kpis/queries";
import {
  itemKey,
  itemKpi,
  itemSearch,
  rowKeyToFill,
  selectedItemKey,
  type SheetItem,
} from "@/features/my-kpis/selection";
import {
  readerIsBesideList,
  useEntrySheet,
  type EntrySheet,
} from "@/features/my-kpis/use-entry-sheet";
import { useSavedToast } from "@/features/my-kpis/use-undo-entries";
import { KpiView } from "@/features/objectives/components/kpi-view";
import { useKpiReaderPanels, type KpiPanels } from "@/features/objectives/kpi-panels";
import { useKpi } from "@/features/objectives/queries";
import { EmptyState } from "@/shared/async/empty-state";
import { PageFrame } from "@/shared/components/page-frame";
import { flattenPages } from "@/shared/data-table/load-more";
import { useListSearch } from "@/shared/data-table/use-list-search";
import { useReader } from "@/shared/list-reader/context";
import { steppedInReader } from "@/shared/list-reader/history-state";
import { ListReader } from "@/shared/list-reader/list-reader";
import {
  ReaderBody,
  ReaderError,
  ReaderHeader,
  ReaderPending,
} from "@/shared/list-reader/reader-parts";
import { DiscardChangesGuard } from "@/shared/overlays/discard-guard";
import { skipNextDiscardGuard, useOverlayParam } from "@/shared/overlays/use-overlay-param";

const routeApi = getRouteApi("/_app/my-kpis");

export function MyKpisPage() {
  const inNav = useRoleHasArea("/my-kpis");
  if (!inNav) return <NotFound embedded />;
  return <MyKpisContent />;
}

function MyKpisContent() {
  const { year } = routeApi.useSearch();
  const { t } = useLingui();
  const list = useListSearch();
  const thisYear = useThisYear();
  const divisionId = useActiveDivisionId() ?? "";
  const shownYear = year ?? thisYear;
  return (
    <PageFrame
      title={t`My KPIs`}
      body="fill"
      controls={
        <YearSelect
          year={shownYear}
          onChange={(next) =>
            whenSwitchAllowed(() =>
              list.setFilters({ year: next, kpi: undefined, at: undefined, checkin: undefined }),
            )
          }
          className="w-24 shrink-0"
        />
      }
    >
      <MyKpisSheet key={divisionId} divisionId={divisionId} year={shownYear} />
    </PageFrame>
  );
}

function useLandOnRow({
  ready,
  hasMore,
  loadMore,
  openEarly,
}: {
  ready: boolean;
  hasMore: boolean;
  loadMore: () => void;
  openEarly: (kpiId: string) => boolean;
}) {
  const { kpi, checkin } = routeApi.useSearch();
  const navigate = useNavigate();
  useEffect(() => {
    if (!checkin || !ready) return;
    const wanted = checkin === "new" ? kpi : undefined;
    const row = wanted
      ? document.querySelector<HTMLElement>(`[data-entry-kpi="${wanted}"]`)
      : document.querySelector<HTMLElement>("[data-entry-kpi]");
    if (wanted && !row && hasMore) {
      loadMore();
      return;
    }
    if (wanted && !row) {
      void navigate({
        to: "/kpis/$kpiId",
        params: { kpiId: wanted },
        search: { checkin: "new" },
        replace: true,
      });
      return;
    }
    const input = row?.querySelector<HTMLElement>("[data-entry-input]");
    if (!input && wanted && openEarly(wanted)) return;
    const beside = readerIsBesideList(row?.closest("[data-list-reader]") ?? null);
    row?.scrollIntoView({ block: "center" });
    void navigate({
      to: ".",
      search: (prev) => ({ ...prev, kpi: beside ? wanted : undefined, checkin: undefined }),
      replace: true,
      resetScroll: false,
    }).then(() =>
      (input ?? row?.querySelector<HTMLElement>("a[href]"))?.focus({ preventScroll: true }),
    );
  });
}

function KpiPane({
  kpiId,
  listed,
  divisionId,
  entryKeyFor,
  sheet,
  onLeave,
}: {
  kpiId: string;
  listed: KpiWithObjective | undefined;
  divisionId: string;
  entryKeyFor: (periodStart: string | undefined) => string | undefined;
  sheet: EntrySheet;
  onLeave: () => Promise<unknown>;
}) {
  const { t } = useLingui();
  const query = useKpi(kpiId);
  const panels = useKpiReaderPanels();
  const reader = useReader();
  const openActual: KpiPanels["actual"]["open"] = (mode, period) => {
    const key = mode === "new" ? entryKeyFor(period) : undefined;
    if (key === undefined) {
      panels.actual.open(mode, period);
      return;
    }
    sheet.fillIn(key);
    if (!reader?.single) return;
    reader.close();
    claimNavigationFocus(() => sheet.findInput(key));
  };
  const kpi: Kpi | undefined = query.data ?? listed?.kpi;
  const elsewhere = kpi !== undefined && kpi.division_id !== divisionId;
  const leave = useEffectEvent(() => void onLeave());
  useEffect(() => {
    if (elsewhere) leave();
  }, [elsewhere]);
  if (elsewhere) return <ReaderPending />;
  if (kpi)
    return (
      <>
        <ReaderHeader />
        <ReaderBody>
          <KpiView
            key={kpi.id}
            kpi={kpi}
            knownObjective={listed?.objective}
            panels={{ ...panels, actual: { ...panels.actual, open: openActual } }}
            recordIsPrimary={false}
            onDeleted={onLeave}
          />
        </ReaderBody>
      </>
    );
  if (query.error)
    return (
      <ReaderError
        error={query.error}
        errorTitle={t`KPI couldn’t be loaded`}
        unavailableTitle={t`KPI not available`}
        onRetry={() => void query.refetch()}
      />
    );
  return <ReaderPending />;
}

type WaitingSwitch = { proceed: () => void; picker: HTMLElement | null };

function EntryDiscardGuard({ sheet, year }: { sheet: EntrySheet; year: number }) {
  const thisYear = useThisYear();
  const [waiting, setWaiting] = useState<WaitingSwitch | null>(null);
  const { dirty } = sheet;
  useEffect(
    () => (dirty ? guardSwitch((proceed, picker) => setWaiting({ proceed, picker })) : undefined),
    [dirty],
  );
  const discard = useEffectEvent(() => sheet.discard());
  useEffect(() => discard(), [year]);
  const yearOf = (search: unknown) => (search as { year?: number }).year ?? thisYear;
  return (
    <DiscardChangesGuard
      dirty={dirty}
      allows={(current, next) =>
        current.pathname === next.pathname && yearOf(current.search) === yearOf(next.search)
      }
      cancel={{
        requested: waiting !== null,
        onKeep: () => {
          setWaiting(null);
          focusAfterDialog(waiting?.picker ?? null);
        },
        onDiscard: () => {
          sheet.discard();
          setWaiting(null);
          skipNextDiscardGuard();
          waiting?.proceed();
        },
      }}
    />
  );
}

function MyKpisSheet({ divisionId, year }: { divisionId: string; year: number }) {
  const { t } = useLingui();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const search = routeApi.useSearch();
  const dueQuery = useDueKpis();
  const otherQuery = useOtherKpis(year);
  const due = flattenPages(dueQuery.data);
  const others = [...withoutDueRow(due, year), ...flattenPages(otherQuery.data)];
  const headingRef = useRef<HTMLSpanElement>(null);
  const showSaved = useSavedToast();

  const landing = search.checkin !== undefined;
  const openKpiId = landing ? undefined : search.kpi;
  const goTo = (next: { kpi?: string; at?: string }) =>
    navigate({
      to: "/my-kpis",
      search: { year: search.year, ...next },
      state: steppedInReader,
      replace: true,
      resetScroll: false,
    });

  const sheet = useEntrySheet({
    due,
    others,
    onSaved: showSaved,
    onNothingLeft: () => headingRef.current?.focus(),
    onFollow: ({ key, kpi, period }) => {
      const onlyKpi = !sheet.rows.some((row) => row.target.key === key);
      if (key === selectedKey || (onlyKpi && kpi.id === selectedKey)) return false;
      void goTo({ kpi: kpi.id, ...(onlyKpi ? {} : { at: period.start }) });
      return true;
    },
  });
  const selectedKey = selectedItemKey(sheet.rows, openKpiId, search.at);
  const entryKeyFor = (periodStart: string | undefined) => {
    if (!openKpiId) return undefined;
    const early = sheet.earlyOf(openKpiId);
    const openedEarly =
      early && sheet.isOpen(early.key) && (!periodStart || periodStart === early.period.start);
    return (
      rowKeyToFill(sheet.rows, openKpiId, periodStart, selectedKey) ??
      (openedEarly ? early.key : undefined)
    );
  };
  const { keepEntryFocus } = sheet;
  const keepFocus = useEffectEvent(() => keepEntryFocus());
  useLayoutEffect(() => keepFocus(), [selectedKey]);

  const nothingShown = sheet.rows.length === 0 && others.length === 0;
  const loading =
    divisionId !== "" &&
    (dueQuery.isPending || otherQuery.isPending || (nothingShown && otherQuery.isPlaceholderData));
  const othersReplaced = otherQuery.isPlaceholderData;
  const error = dueQuery.error ?? otherQuery.error;
  const failed = Boolean(error) && (!dueQuery.data || !otherQuery.data);
  useLandOnRow({
    ready: !loading && !othersReplaced && !failed,
    hasMore: dueQuery.hasNextPage || otherQuery.hasNextPage,
    loadMore: () => {
      if (dueQuery.hasNextPage && !dueQuery.isFetching) void dueQuery.fetchNextPage();
      if (otherQuery.hasNextPage && !otherQuery.isFetching) void otherQuery.fetchNextPage();
    },
    openEarly: (kpiId) => {
      const target = sheet.earlyOf(kpiId);
      if (target) sheet.openEarly(target.key);
      return target !== undefined;
    },
  });

  const dueItems = sheet.rows.map((row): SheetItem => ({ kind: "due", row }));
  const otherItems = others.map((item): SheetItem => ({ kind: "other", item }));
  const items = [...dueItems, ...otherItems];
  const listed = items.map(itemKpi).find(({ kpi }) => kpi.id === openKpiId);

  const beside = useOverlayParam("peek");
  const openHere = useEffectEvent((kpiId: string) => {
    const item = items.find((candidate) => itemKpi(candidate).kpi.id === kpiId);
    if (item) void navigate({ to: "/my-kpis", search: { year: search.year, ...itemSearch(item) } });
    return item !== undefined;
  });
  useEffect(() => setRecordOpener((target) => target.kind === "kpi" && openHere(target.id)), []);

  const usesPeriodActuals = others.some(
    ({ kpi }) => kpi.actual_source === "checkins" && canFill(kpi),
  );
  const showsDue = dueItems.length > 0 || usesPeriodActuals;
  return (
    <div
      {...sheet.containerProps}
      className="flex min-h-0 min-w-0 flex-1 flex-col [overflow-anchor:none]"
    >
      <ListReader<SheetItem>
        name="my-kpis"
        scrollKey={`${divisionId}:${year}`}
        listLabel={t`My KPIs`}
        readerLabel={t`KPI`}
        listWidth="wide"
        skeletonLead={false}
        listTop={<ScoreSummary year={year} />}
        listFooter={sheet.hasInputs && !loading ? <EntrySaveBar sheet={sheet} /> : null}
        groups={[
          ...(showsDue
            ? [
                {
                  id: "due",
                  label: (
                    <span ref={headingRef} tabIndex={-1} className="outline-none">
                      {dueItems.length > 0 ? t`To fill in` : t`All actuals are filled in`}
                    </span>
                  ),
                  ...(dueItems.length > 0 ? { count: dueItems.length } : {}),
                  items: dueItems,
                  paging: dueQuery,
                },
              ]
            : []),
          ...(otherItems.length > 0
            ? [{ id: "other", label: t`Other KPIs`, items: otherItems, paging: otherQuery }]
            : []),
        ]}
        getKey={itemKey}
        linkTo={(item) => ({ to: "/my-kpis", search: { year: search.year, ...itemSearch(item) } })}
        renderRow={(item) =>
          item.kind === "due" ? (
            <DueRow row={item.row} sheet={sheet} />
          ) : (
            <OtherRow item={item.item} sheet={sheet} />
          )
        }
        selectedKey={selectedKey}
        closeTo={{ to: "/my-kpis", search: { year: search.year } }}
        autoSelectFirst={!landing && !beside.isOpen}
        onPrefetch={(key) => {
          const item = items.find((candidate) => itemKey(candidate) === key);
          return item && queryClient.prefetchQuery(getGetKpiQueryOptions(itemKpi(item).kpi.id));
        }}
        query={{
          isPending: loading && !failed,
          error: failed ? error : null,
          refetch: () => Promise.all([dueQuery.refetch(), otherQuery.refetch()]),
          isPlaceholderData: othersReplaced,
        }}
        errorTitle={t`KPIs couldn’t be loaded`}
        empty={<EmptyState title={t`No KPIs in ${year}`} />}
      >
        {openKpiId ? (
          <KpiPane
            key={openKpiId}
            kpiId={openKpiId}
            listed={listed}
            divisionId={divisionId}
            entryKeyFor={entryKeyFor}
            sheet={sheet}
            onLeave={() => goTo({})}
          />
        ) : null}
      </ListReader>
      <EntryDiscardGuard sheet={sheet} year={year} />
    </div>
  );
}
