import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import { getRouteApi, useNavigate, useRouter } from "@tanstack/react-router";
import { Suspense, useEffect, useState } from "react";

import { NotFound } from "@/app/access-pages";
import { useRoleHasArea } from "@/app/shell/use-page-title";
import { useGetKpi } from "@/api/generated/endpoints/kpis/kpis";
import type { KpiCheckin } from "@/api/generated/model/kpiCheckin";
import type { KpiWithObjective } from "@/api/generated/model/kpiWithObjective";
import { useThisYear, YearSelect } from "@/features/dashboard/components/dashboard-controls";
import {
  canCheckin,
  KpisToUpdate,
  orderKpisToUpdate,
} from "@/features/my-kpis/components/kpis-to-update";
import { MyKpiList } from "@/features/my-kpis/components/my-kpi-list";
import {
  handledKey,
  nextPeriodOf,
  periodsToFill,
  periodsToFillCount,
} from "@/features/my-kpis/fill-all";
import { useMyKpis } from "@/features/my-kpis/queries";
import { useKpisToUpdate } from "@/features/objectives/kpi-list-queries";
import { LoadingStatus, SkeletonBlock } from "@/shared/async/skeletons";
import { PageHeader } from "@/shared/components/page";
import { flattenPages } from "@/shared/data-table/load-more";
import { useListSearch } from "@/shared/data-table/use-list-search";
import { lazyWithRetry } from "@/shared/lib/lazy";
import { useRememberListSearch } from "@/shared/lib/list-memory";
import { todayInZone, useOrgTimeZone } from "@/shared/lib/org-date";
import { cn } from "@/shared/lib/utils";
import { skipNextDiscardGuard, useMountAfterFirstOpen } from "@/shared/overlays/use-overlay-param";

const CheckinDialog = lazyWithRetry(
  () => import("@/features/objectives/components/checkin-dialog"),
);

const title = msg`My KPIs`;
const routeApi = getRouteApi("/_app/my-kpis");

function useCloseCheckin() {
  const router = useRouter();
  const navigate = useNavigate();
  return (options?: { force?: boolean }) => {
    if (options?.force) skipNextDiscardGuard();
    if (router.state.location.state.palemoOverlay === "checkin" && window.history.length > 1) {
      router.history.back();
      return;
    }
    void navigate({
      to: ".",
      search: (prev) => ({ ...prev, kpi: undefined, checkin: undefined }),
      replace: true,
      resetScroll: false,
    });
  };
}

type FillRun = {
  kpiIds: readonly string[];
  total: number;
  processed: number;
  handled: ReadonlySet<string>;
  finished: ReadonlySet<string>;
};

function startFillRun(rows: readonly KpiWithObjective[]): FillRun {
  const fillable = rows.filter((r) => canCheckin(r.kpi));
  return {
    kpiIds: fillable.map((r) => r.kpi.id),
    total: fillable.reduce((sum, r) => sum + periodsToFillCount(r.kpi), 0),
    processed: 0,
    handled: new Set(),
    finished: new Set(),
  };
}

function useFillRun(active: boolean, rows: readonly KpiWithObjective[], rowsReady: boolean) {
  const today = todayInZone(useOrgTimeZone());
  const [run, setRun] = useState<FillRun | null>(null);
  if (!active && run !== null) setRun(null);
  if (active && run === null && rowsReady) setRun(startFillRun(rows));
  const currentKpiId = run?.kpiIds.find((id) => !run.finished.has(id));
  const kpiQuery = useGetKpi(currentKpiId ?? "", { query: { enabled: Boolean(currentKpiId) } });
  const kpi = kpiQuery.data?.id === currentKpiId ? kpiQuery.data : undefined;
  const targetPeriod = kpi && run ? nextPeriodOf(kpi, today, run.handled) : undefined;
  const kpiHasNothingLeft =
    run !== null && kpi !== undefined && !kpiQuery.isFetching && targetPeriod === undefined;
  if (kpiHasNothingLeft && currentKpiId) {
    setRun({ ...run, finished: new Set([...run.finished, currentKpiId]) });
  }
  const markHandled = (kpiId: string, periodStart: string | undefined) => {
    if (!run) return;
    const handled = new Set(run.handled);
    if (periodStart) handled.add(handledKey(kpiId, periodStart));
    setRun({ ...run, processed: run.processed + 1, handled });
  };
  const skipKpi = (kpiId: string, remaining: number) => {
    if (!run) return;
    setRun({
      ...run,
      processed: run.processed + Math.max(remaining, 1),
      finished: new Set([...run.finished, kpiId]),
    });
  };
  return {
    run,
    done: run !== null && currentKpiId === undefined,
    kpiId: currentKpiId,
    targetPeriod,
    onSaved: ({ kpiId, checkin }: { kpiId: string; checkin: KpiCheckin | null }) =>
      markHandled(kpiId, checkin?.period.start ?? targetPeriod),
    onSkip: () => {
      if (!currentKpiId) return;
      if (kpi && kpi.permissions?.can_checkin !== true) {
        skipKpi(currentKpiId, periodsToFill(kpi, today).length);
        return;
      }
      if (targetPeriod) markHandled(currentKpiId, targetPeriod);
    },
    position: (run?.processed ?? 0) + 1,
    total: Math.max(run?.total ?? 0, (run?.processed ?? 0) + 1),
  };
}

export function MyKpisPage() {
  const inNav = useRoleHasArea("/my-kpis");
  if (!inNav) return <NotFound embedded />;
  return <MyKpisContent />;
}

function MyKpisContent() {
  const { t } = useLingui();
  const search = routeApi.useSearch();
  useRememberListSearch();
  const list = useListSearch();
  const navigate = useNavigate();
  const thisYear = useThisYear();
  const year = search.year ?? thisYear;
  const kpisQuery = useKpisToUpdate();
  const kpiRows = orderKpisToUpdate(kpisQuery.data?.items ?? []);
  const kpiRowIds = new Set(kpiRows.map((row) => row.kpi.id));
  const myKpisQuery = useMyKpis(year);
  const closeCheckin = useCloseCheckin();
  const openCheckin = (value: "new" | "all", kpiId?: string) =>
    void navigate({
      to: ".",
      search: (prev) => ({ ...prev, kpi: kpiId, checkin: value }),
      state: (prev) => ({ ...prev, palemoOverlay: "checkin" }),
      resetScroll: false,
    });
  const fillAll = search.checkin === "all";
  const fill = useFillRun(fillAll, kpiRows, Boolean(kpisQuery.data));
  useEffect(() => {
    if (fillAll && fill.done) closeCheckin({ force: true });
  }, [fillAll, fill.done, closeCheckin]);
  const checkinOpen =
    search.checkin === "new" ? Boolean(search.kpi) : fillAll && fill.run !== null && !fill.done;
  const checkinKpiId = fillAll ? fill.kpiId : search.kpi;
  const checkinMounted = useMountAfterFirstOpen(checkinOpen);
  const loading = kpisQuery.isPending || myKpisQuery.isPending;

  return (
    <>
      <PageHeader title={title} />
      {loading ? (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-4" aria-hidden="true">
          <SkeletonBlock className="h-[3.75rem] w-full rounded-lg sm:w-[30rem]" />
          <SkeletonBlock className="h-72 w-full rounded-xl" />
        </div>
      ) : (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-6">
          <KpisToUpdate
            items={kpiRows}
            error={kpisQuery.error}
            onRetry={() => void kpisQuery.refetch()}
            onCheckin={(kpiId) => openCheckin("new", kpiId)}
            onFillAll={() => openCheckin("all")}
          />
          <div
            aria-busy={myKpisQuery.isPlaceholderData || undefined}
            className={cn(
              "transition-opacity",
              myKpisQuery.isPlaceholderData ? "opacity-60" : null,
            )}
          >
            <MyKpiList
              year={year}
              yearControl={
                <YearSelect
                  year={year}
                  onChange={(y) => list.setFilters({ year: y })}
                  className="w-32"
                />
              }
              items={flattenPages(myKpisQuery.data)}
              listedAboveIds={kpiRowIds}
              error={myKpisQuery.error}
              hasNextPage={myKpisQuery.hasNextPage && !myKpisQuery.isPlaceholderData}
              isFetchingNextPage={myKpisQuery.isFetchingNextPage}
              fetchNextPage={() => myKpisQuery.fetchNextPage()}
              onRetry={() => void myKpisQuery.refetch()}
              onCheckin={(kpiId) => openCheckin("new", kpiId)}
            />
          </div>
        </div>
      )}
      {loading ? <LoadingStatus label={t`Loading KPIs…`} /> : null}
      {checkinMounted ? (
        <Suspense fallback={null}>
          <CheckinDialog
            open={checkinOpen}
            onClose={closeCheckin}
            kpiId={checkinKpiId}
            mode="new"
            {...(fillAll && fill.run
              ? {
                  periodStart: fill.targetPeriod,
                  onSaved: fill.onSaved,
                  sequence: {
                    position: fill.position,
                    total: fill.total,
                    onSkip: fill.onSkip,
                  },
                }
              : {})}
          />
        </Suspense>
      ) : null}
    </>
  );
}
