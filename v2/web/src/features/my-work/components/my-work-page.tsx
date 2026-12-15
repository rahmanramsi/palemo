import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import { getRouteApi, useNavigate, useRouter } from "@tanstack/react-router";
import { Loader2Icon, PlusIcon } from "lucide-react";
import { Suspense, useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";

import { lazyWithRetry } from "@/shared/lib/lazy";
import { isForbiddenError } from "@/api/client";
import { Forbidden, NotFound } from "@/app/access-pages";
import { useRoleHasArea } from "@/app/shell/use-page-title";
import { useGetKpi } from "@/api/generated/endpoints/kpis/kpis";
import type { KpiCheckin } from "@/api/generated/model/kpiCheckin";
import type { KpiWithObjective } from "@/api/generated/model/kpiWithObjective";
import { Button } from "@/components/ui/button";
import { DueSelect } from "@/features/my-work/components/due-filter";
import { MyTaskCard, TASK_CARD_MIN_H } from "@/features/my-work/components/my-task-card";
import {
  canCheckin,
  KpisToUpdate,
  orderKpisToUpdate,
} from "@/features/my-work/components/kpis-to-update";
import { MyKpis } from "@/features/my-work/components/my-kpis";
import { MyWorkEmpty } from "@/features/my-work/components/my-work-empty";
import { useMyKpis, useMyTasks } from "@/features/my-work/queries";
import {
  handledKey,
  nextPeriodOf,
  periodsToFill,
  periodsToFillCount,
} from "@/features/my-work/fill-all";
import { useKpisToUpdate } from "@/features/objectives/kpi-list-queries";
import { EmptyState } from "@/shared/async/empty-state";
import { ErrorState } from "@/shared/async/error-state";
import { LoadingStatus, SkeletonBlock } from "@/shared/async/skeletons";
import { PageHeader } from "@/shared/components/page";
import { ListSearchBox } from "@/shared/data-table/list-search-box";
import { flattenPages, LoadMoreButton } from "@/shared/data-table/load-more";
import { useListSearch } from "@/shared/data-table/use-list-search";
import { todayInZone, useOrgTimeZone } from "@/shared/lib/org-date";
import { cn } from "@/shared/lib/utils";
import {
  skipNextDiscardGuard,
  useMountAfterFirstOpen,
  useOverlayParam,
} from "@/shared/overlays/use-overlay-param";
import { useRememberListSearch } from "@/shared/lib/list-memory";
import type { Task } from "@/api/generated/model/task";
import { useSession } from "@/app/session";
import { RejectedToggle, TaskBoardView, TaskViewSwitch } from "@/features/tasks/board/board-view";

const CreateTaskDialog = lazyWithRetry(() => import("@/shared/tasks/create-task-dialog"));
const CheckinDialog = lazyWithRetry(
  () => import("@/features/objectives/components/checkin-dialog"),
);
const preloadCreateTask = () => void CreateTaskDialog.preload();

function ReportMountedNextFrameSoFirstOpenRunsEnterTransition({
  setMounted,
}: {
  setMounted: Dispatch<SetStateAction<boolean>>;
}) {
  useEffect(() => {
    const frame = requestAnimationFrame(() => setMounted(true));
    return () => cancelAnimationFrame(frame);
  }, [setMounted]);
  return null;
}

function useIdlePreload() {
  useEffect(() => {
    if (typeof requestIdleCallback === "function") {
      const id = requestIdleCallback(preloadCreateTask, { timeout: 4000 });
      return () => cancelIdleCallback(id);
    }
    const id = window.setTimeout(preloadCreateTask, 2000);
    return () => window.clearTimeout(id);
  }, []);
}

const title = msg`My work`;
const listGrid = "grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3";

type DueGroup = "overdue" | "today" | "later" | "none";

function dueGroupOf(task: Task, today: string): DueGroup {
  if (!task.due_date) return "none";
  if (task.due_date < today) return "overdue";
  if (task.due_date === today) return "today";
  return "later";
}

function DueGroups({ tasks, today }: { tasks: Task[]; today: string }) {
  const { t } = useLingui();
  const labels: Record<DueGroup, string> = {
    overdue: t`Overdue`,
    today: t`Today`,
    later: t`Later`,
    none: t`No due date`,
  };
  const order: DueGroup[] = ["overdue", "today", "later", "none"];
  return (
    <div className="grid gap-6">
      {order.map((group) => {
        const items = tasks.filter((task) => dueGroupOf(task, today) === group);
        if (items.length === 0) return null;
        const headingId = `my-work-due-${group}`;
        return (
          <section
            key={group}
            aria-labelledby={headingId}
            className="grid gap-3"
            data-due-group={group}
          >
            <h2 id={headingId} className="font-heading text-base font-semibold">
              {labels[group]}{" "}
              <span className="font-numeric text-sm font-medium text-muted-foreground tabular-nums">
                {items.length}
              </span>
            </h2>
            <ul className={listGrid}>
              {items.map((task) => (
                <li key={task.id} className="grid min-w-0">
                  <MyTaskCard task={task} heading="h3" />
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
const routeApi = getRouteApi("/_app/my-work");

function useCloseCreate() {
  const router = useRouter();
  const navigate = useNavigate();
  return (options?: { force?: boolean }) => {
    if (options?.force) skipNextDiscardGuard();
    if (router.state.location.state.palemoOverlay === "new" && window.history.length > 1) {
      router.history.back();
      return;
    }
    void navigate({
      to: ".",
      search: (prev) => ({
        ...prev,
        new: undefined,
        division_id: undefined,
      }),
      replace: true,
      resetScroll: false,
    });
  };
}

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

export function MyWorkPage() {
  const inNav = useRoleHasArea("/my-work");
  if (!inNav) return <NotFound embedded />;
  return <MyWorkContent />;
}

function MyWorkContent() {
  const { t } = useLingui();
  const search = routeApi.useSearch();
  useRememberListSearch();
  const list = useListSearch();
  const board = search.view === "board";
  const { me } = useSession();
  const query = useMyTasks(search.due, search.q, !board);
  const today = todayInZone(useOrgTimeZone());
  const navigate = useNavigate();
  const kpisQuery = useKpisToUpdate();
  const kpiRows = orderKpisToUpdate(kpisQuery.data?.items ?? []);
  const kpiYear = Number(todayInZone(useOrgTimeZone()).slice(0, 4));
  const myKpisQuery = useMyKpis(kpiYear);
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
  const overlay = useOverlayParam("new");
  const closeCreate = useCloseCreate();
  const createOpen = overlay.value === "task";
  const createMounted = useMountAfterFirstOpen(createOpen);
  const [dialogMounted, setDialogMounted] = useState(false);
  const createPending = createOpen && !dialogMounted;
  const createButtonRef = useRef<HTMLButtonElement>(null);
  useIdlePreload();
  useEffect(() => {
    if (!createPending) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeCreate();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [createPending, closeCreate]);

  if (isForbiddenError(query.error))
    return <Forbidden embedded requestId={query.error.requestId} />;

  const tasks = flattenPages(query.data);
  const newTaskButton = (
    <Button
      ref={createButtonRef}
      onClick={() => {
        if (!createOpen) overlay.open("task");
      }}
      onPointerEnter={preloadCreateTask}
      onPointerDown={preloadCreateTask}
      onFocus={preloadCreateTask}
      aria-busy={createPending || undefined}
      className="pointer-coarse:h-11"
    >
      {createPending ? (
        <Loader2Icon
          aria-hidden="true"
          data-icon="inline-start"
          className="animate-spin motion-reduce:animate-none"
        />
      ) : (
        <PlusIcon aria-hidden="true" data-icon="inline-start" />
      )}
      {t`Create task`}
    </Button>
  );

  let content;
  if (query.isPending || kpisQuery.isPending) {
    content = (
      <>
        <div className={listGrid} aria-hidden="true">
          {Array.from({ length: 6 }, (_, i) => (
            <SkeletonBlock key={i} className={cn("rounded-xl", TASK_CARD_MIN_H)} />
          ))}
        </div>
        <LoadingStatus label={t`Loading tasks…`} />
      </>
    );
  } else if (query.error && tasks.length === 0) {
    content = (
      <ErrorState
        error={query.error}
        title={t`Tasks couldn’t be loaded`}
        onRetry={() => void query.refetch()}
      />
    );
  } else if (tasks.length === 0 && search.q) {
    content = (
      <EmptyState
        kind="no-results"
        title={
          search.due === "closed"
            ? t`No done or rejected tasks match “${search.q}”`
            : t`No open tasks match “${search.q}”`
        }
        onClearFilters={() => list.clearFilters(["q"])}
      />
    );
  } else if (tasks.length === 0) {
    content = (
      <MyWorkEmpty
        due={search.due}
        onCreate={() => {
          preloadCreateTask();
          if (!createOpen) overlay.open("task");
        }}
      />
    );
  } else {
    content = (
      <>
        {search.due === "all" ? (
          <DueGroups tasks={tasks} today={today} />
        ) : (
          <ul
            aria-busy={query.isPlaceholderData || undefined}
            className={cn(
              listGrid,
              "transition-opacity",
              query.isPlaceholderData ? "opacity-60" : null,
            )}
          >
            {tasks.map((task) => (
              <li key={task.id} className="grid min-w-0">
                <MyTaskCard task={task} />
              </li>
            ))}
          </ul>
        )}
        {query.isFetchNextPageError ? (
          <ErrorState
            className="mt-4"
            error={query.error}
            onRetry={() => void query.fetchNextPage()}
          />
        ) : (
          <LoadMoreButton
            hasNextPage={query.hasNextPage && !query.isPlaceholderData}
            isFetchingNextPage={query.isFetchingNextPage}
            fetchNextPage={() => query.fetchNextPage()}
          >
            {t`Load more tasks`}
          </LoadMoreButton>
        )}
      </>
    );
  }

  return (
    <>
      <PageHeader title={title} actions={newTaskButton} />
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
        {kpisQuery.isPending ? (
          <div key="kpis-pending" className="grid grid-cols-[minmax(0,1fr)] gap-4">
            <SkeletonBlock className="h-[3.75rem] w-full rounded-lg sm:w-[30rem]" />
            {content}
          </div>
        ) : (
          <>
            <KpisToUpdate
              items={kpiRows}
              error={kpisQuery.error}
              onRetry={() => void kpisQuery.refetch()}
              onCheckin={(kpiId) => openCheckin("new", kpiId)}
              onFillAll={() => openCheckin("all")}
            />
            <div className="flex flex-wrap items-end gap-3">
              <TaskViewSwitch view={board ? "board" : "list"} />
              {board ? (
                <RejectedToggle shown={search.rejected === "show"} />
              ) : (
                <div
                  role="search"
                  aria-label={t`Filter tasks`}
                  className="grid grid-cols-[minmax(0,9rem)_minmax(0,1fr)] items-end gap-3 sm:w-fit sm:grid-cols-[11rem_18rem]"
                >
                  <DueSelect current={search.due} />
                  <ListSearchBox q={search.q} maxLength={200} placeholder={t`Task title`} />
                </div>
              )}
            </div>
            <section key="tasks" aria-label={t`Tasks`}>
              {board && me ? (
                <TaskBoardView
                  scope={{ assignee_id: me.user.id }}
                  label={t`My tasks`}
                  showRejected={search.rejected === "show"}
                />
              ) : (
                content
              )}
            </section>
            {query.isPending || myKpisQuery.isPending ? null : (
              <MyKpis
                year={kpiYear}
                items={flattenPages(myKpisQuery.data)}
                error={myKpisQuery.error}
                hasNextPage={myKpisQuery.hasNextPage}
                isFetchingNextPage={myKpisQuery.isFetchingNextPage}
                fetchNextPage={() => myKpisQuery.fetchNextPage()}
                onRetry={() => void myKpisQuery.refetch()}
                onCheckin={(kpiId) => openCheckin("new", kpiId)}
              />
            )}
          </>
        )}
      </div>
      {createMounted ? (
        <Suspense fallback={null}>
          <ReportMountedNextFrameSoFirstOpenRunsEnterTransition setMounted={setDialogMounted} />
          <CreateTaskDialog
            open={createOpen && dialogMounted}
            onClose={closeCreate}
            finalFocus={createButtonRef}
            parent={{ kind: "standalone", divisionId: search.division_id }}
          />
        </Suspense>
      ) : null}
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
