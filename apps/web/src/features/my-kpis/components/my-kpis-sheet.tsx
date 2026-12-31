import { useLingui } from "@lingui/react/macro";
import { useQueryClient } from "@tanstack/react-query";
import { getRouteApi, useNavigate, useRouter } from "@tanstack/react-router";
import { useEffect, useEffectEvent, useRef, useState } from "react";

import { getGetKpiQueryOptions } from "@/api/generated/endpoints/kpis/kpis";
import type { KpiWithObjective } from "@/api/generated/model/kpiWithObjective";
import { KpiContent } from "@/features/dashboard/panel/kpi-record";
import { SidePanelLayout } from "@/features/dashboard/panel/side-panel";
import { usePageRecordOpener } from "@/features/dashboard/panel/use-page-record-opener";
import { usePanelHistory } from "@/features/dashboard/panel/use-panel-history";
import { EntryDiscardGuard } from "@/features/my-kpis/components/entry-discard-guard";
import { EntryList } from "@/features/my-kpis/components/entry-list";
import { EntrySaveBar } from "@/features/my-kpis/components/entry-save-bar";
import { ScoreSummary } from "@/features/my-kpis/components/score-summary";
import { canFill, withoutDueRow } from "@/features/my-kpis/entry-state";
import { useDueKpis, useOtherKpis } from "@/features/my-kpis/queries";
import { rowKeyToFill, selectedItemKey, type RowAddress } from "@/features/my-kpis/selection";
import { useEntrySheet } from "@/features/my-kpis/use-entry-sheet";
import { useLandOnRow } from "@/features/my-kpis/use-land-on-row";
import { useRowKeys } from "@/features/my-kpis/use-row-keys";
import { useSavedToast } from "@/features/my-kpis/use-undo-entries";
import { useKpiReaderPanels, type KpiPanels } from "@/features/objectives/kpi-panels";
import { useKpi } from "@/features/objectives/queries";
import { flattenPages } from "@/shared/data-table/load-more";
import { useIsMobile } from "@/shared/overlays/use-media-query";

const routeApi = getRouteApi("/_app/my-kpis");
const CLOSED = { kpi: undefined, at: undefined };

function panelCoversList(): boolean {
  const panel = document.querySelector("[data-side-panel]");
  return panel === null || getComputedStyle(panel).position === "absolute";
}

function KpiPane({
  kpiId,
  listed,
  divisionId,
  openActual,
  onLeave,
}: {
  kpiId: string;
  listed: KpiWithObjective | undefined;
  divisionId: string;
  openActual: (panels: KpiPanels) => KpiPanels["actual"]["open"];
  onLeave: () => void;
}) {
  const panels = useKpiReaderPanels();
  const kpi = useKpi(kpiId).data ?? listed?.kpi;
  const elsewhere = kpi !== undefined && kpi.division_id !== divisionId;
  const leave = useEffectEvent(() => onLeave());
  useEffect(() => {
    if (elsewhere) leave();
  }, [elsewhere]);
  if (elsewhere) return null;
  return (
    <KpiContent
      kpiId={kpiId}
      listed={listed}
      panels={{ ...panels, actual: { ...panels.actual, open: openActual(panels) } }}
      recordIsPrimary={false}
      onGone={onLeave}
    />
  );
}

export function MyKpisSheet({ divisionId, year }: { divisionId: string; year: number }) {
  const { t } = useLingui();
  const navigate = useNavigate();
  const router = useRouter();
  const queryClient = useQueryClient();
  const phone = useIsMobile();
  const search = routeApi.useSearch();
  const history = usePanelHistory("kpi");
  const dueQuery = useDueKpis();
  const otherQuery = useOtherKpis(year);
  const due = flattenPages(dueQuery.data);
  const others = [...withoutDueRow(due, year), ...flattenPages(otherQuery.data)];
  const headingRef = useRef<HTMLHeadingElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const [byKeyboard, setByKeyboard] = useState(false);
  const showSaved = useSavedToast();
  const sheet = useEntrySheet({
    due,
    others,
    onSaved: showSaved,
    onNothingLeft: () => headingRef.current?.focus(),
  });

  const openKpiId = search.checkin === undefined ? search.kpi : undefined;
  const selectedKey = selectedItemKey(sheet.rows, openKpiId, search.at);
  const listed = [...sheet.rows.map((row) => row.target), ...others].find(
    ({ kpi }) => kpi.id === openKpiId,
  );

  const openRow = ({ kpi, at }: RowAddress, keyboard: boolean) => {
    opener.current = document.activeElement as HTMLElement | null;
    setByKeyboard(keyboard);
    void history.show({
      kpi,
      at,
      checkin: undefined,
      record: undefined,
      period: undefined,
      task: undefined,
      activity: undefined,
    });
  };
  const addressOf = (key: string): RowAddress => {
    const target = sheet.rows.find((row) => row.target.key === key)?.target;
    return target ? { kpi: target.kpi.id, at: target.period.start } : { kpi: key };
  };
  useRowKeys({
    rootRef: sheet.rootRef,
    selectedKey,
    openRow: (key) => openRow(addressOf(key), false),
  });
  usePageRecordOpener((target) => {
    if (target.kind !== "kpi") return false;
    const row = sheet.rows.find(({ target: { kpi } }) => kpi.id === target.id);
    if (!row && !others.some(({ kpi }) => kpi.id === target.id)) return false;
    openRow(row ? addressOf(row.target.key) : { kpi: target.id }, false);
    return true;
  });

  const closePanel = () => history.close(CLOSED);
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
  const openActual =
    (panels: KpiPanels): KpiPanels["actual"]["open"] =>
    (mode, period) => {
      const key = mode === "new" ? entryKeyFor(period) : undefined;
      if (key === undefined) {
        panels.actual.open(mode, period);
        return;
      }
      sheet.fillIn(key);
      if (phone || panelCoversList()) closePanel();
    };
  const rowLink = () =>
    [...(sheet.rootRef.current?.querySelectorAll<HTMLElement>("[data-row-link]") ?? [])].find(
      (link) => link.dataset["rowLink"] === selectedKey,
    ) ?? (opener.current?.isConnected ? opener.current : null);

  const nothingShown = sheet.rows.length === 0 && others.length === 0;
  const loading =
    divisionId !== "" &&
    (dueQuery.isPending || otherQuery.isPending || (nothingShown && otherQuery.isPlaceholderData));
  const error = dueQuery.error ?? otherQuery.error;
  const failed = Boolean(error) && (!dueQuery.data || !otherQuery.data);
  useLandOnRow({
    ready: !loading && !otherQuery.isPlaceholderData && !failed,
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

  const leavePane = () => {
    if (router.state.location.pathname !== "/my-kpis") return;
    void navigate({
      to: "/my-kpis",
      search: { year: search.year },
      replace: true,
      resetScroll: false,
    });
  };
  const usesPeriodActuals = others.some(
    ({ kpi }) => kpi.actual_source === "checkins" && canFill(kpi),
  );
  return (
    <SidePanelLayout
      content={
        openKpiId
          ? {
              id: openKpiId,
              label: t`KPI`,
              page: { to: "/kpis/$kpiId", params: { kpiId: openKpiId } },
              body: (
                <KpiPane
                  kpiId={openKpiId}
                  listed={listed}
                  divisionId={divisionId}
                  openActual={openActual}
                  onLeave={leavePane}
                />
              ),
            }
          : null
      }
      onClose={closePanel}
      focusOnClose={() => sheet.takeInputToFill() ?? rowLink()}
      focusPanelOnOpen={byKeyboard}
    >
      <div
        {...sheet.containerProps}
        className="@container/sheet flex min-h-0 min-w-0 flex-1 flex-col [overflow-anchor:none]"
      >
        <div
          key={year}
          data-list-scroll=""
          data-load-more-root=""
          data-scroll-restoration-id={`my-kpis:${divisionId}:${year}`}
          className="min-h-0 flex-1 overflow-y-auto overscroll-contain scroll-pt-10 scroll-pb-3 pt-3 pb-4 [overflow-anchor:none] [scrollbar-width:thin] md:px-4"
        >
          <ScoreSummary year={year} />
          <EntryList
            sheet={sheet}
            others={others}
            duePaging={dueQuery}
            otherPaging={otherQuery}
            opening={{
              selectedKey,
              year: search.year,
              open: openRow,
              prefetch: (kpiId) => void queryClient.prefetchQuery(getGetKpiQueryOptions(kpiId)),
            }}
            year={year}
            loading={loading && !failed}
            busy={otherQuery.isPlaceholderData}
            error={failed ? error : null}
            onRetry={() => void Promise.all([dueQuery.refetch(), otherQuery.refetch()])}
            showsDue={sheet.rows.length > 0 || usesPeriodActuals}
            headingRef={headingRef}
          />
        </div>
        {sheet.hasInputs && !loading ? <EntrySaveBar sheet={sheet} /> : null}
        <EntryDiscardGuard sheet={sheet} year={year} />
      </div>
    </SidePanelLayout>
  );
}
