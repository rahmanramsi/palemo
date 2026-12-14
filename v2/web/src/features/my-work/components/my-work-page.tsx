import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import { getRouteApi, useNavigate, useRouter } from "@tanstack/react-router";
import { Loader2Icon, PlusIcon } from "lucide-react";
import { Suspense, useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";

import { lazyWithRetry } from "@/shared/lib/lazy";
import { isForbiddenError } from "@/api/client";
import { Forbidden, NotFound } from "@/app/access-pages";
import { useRoleHasArea } from "@/app/shell/use-page-title";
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

const CreateTaskDialog = lazyWithRetry(() => import("@/shared/tasks/create-task-dialog"));
const CheckinDialog = lazyWithRetry(
  () => import("@/features/objectives/components/checkin-dialog"),
);
/** Warm the dialog chunk on intent (hover, focus, press) and when the page is idle. */
const preloadCreateTask = () => void CreateTaskDialog.preload();

/**
 * Rendered in the same Suspense boundary as the lazy dialog, so it commits together with it. One
 * frame later it reports "mounted": the dialog first mounts closed and then opens, so its enter
 * transition (starting-style) runs on the very first open too.
 */
function ReportMounted({ setMounted }: { setMounted: Dispatch<SetStateAction<boolean>> }) {
  useEffect(() => {
    const frame = requestAnimationFrame(() => setMounted(true));
    return () => cancelAnimationFrame(frame);
  }, [setMounted]);
  return null;
}

/** Idle preload of the "New task" chunk (requestIdleCallback where available). */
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
// grid-cols-1 = minmax(0, 1fr): a card never grows past the column (F-r3-055).
const listGrid = "grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3";
const routeApi = getRouteApi("/_app/my-work");

/**
 * Closes "New task" and drops the parent params with it. Mirrors useOverlayParam().close, which
 * only removes `new`: back in history when the page pushed the entry, otherwise replace the URL.
 */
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

/**
 * Closes the check-in dialog and drops `kpi` with `checkin` (contract §B2): back in history when the
 * page pushed the entry, otherwise replace the URL without both params.
 */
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

/** "Fill all (n)": the KPI ids taken when the mode started and the current position. */
type FillRun = { ids: readonly string[]; index: number };

/**
 * My work (J-S1, UX §7.1): open tasks assigned to me as cards at every size. GET /me/tasks returns
 * open tasks only (no done/rejected), already ordered by due date (nulls last), then urgent first,
 * then id; the list keeps that server order (never re-sorted here) and has no status filter.
 */
/**
 * My work is an area of staff, supervisors and managers only (PLAN §4): a role whose navigation has
 * no My work (admins) gets "Page not available" by URL too (IA-9; display only, the API decides).
 */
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
  const query = useMyTasks(search.due, search.q);
  const navigate = useNavigate();
  const kpisQuery = useKpisToUpdate();
  const kpiRows = orderKpisToUpdate(kpisQuery.data?.items ?? []);
  // "My KPIs": the current year in the organization time zone (like the API's calendar rules).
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
  // "Fill all": snapshot of the fillable KPIs when the mode starts (also after a reload with
  // `?checkin=all`); saving or skipping moves to the next one, the last one closes the dialog.
  const [run, setRun] = useState<FillRun | null>(null);
  const fillAll = search.checkin === "all";
  if (!fillAll && run !== null) setRun(null);
  if (fillAll && run === null && kpisQuery.data) {
    setRun({ ids: kpiRows.filter((r) => canCheckin(r.kpi)).map((r) => r.kpi.id), index: 0 });
  }
  const runEmpty = fillAll && run !== null && run.ids.length === 0;
  useEffect(() => {
    if (runEmpty) closeCheckin({ force: true });
  }, [runEmpty, closeCheckin]);
  const advance = () => {
    if (!run) return;
    if (run.index + 1 >= run.ids.length) closeCheckin({ force: true });
    else setRun({ ids: run.ids, index: run.index + 1 });
  };
  const checkinOpen = search.checkin === "new" ? Boolean(search.kpi) : fillAll && run !== null;
  const checkinKpiId = fillAll ? run?.ids[run.index] : search.kpi;
  const checkinMounted = useMountAfterFirstOpen(checkinOpen);
  const overlay = useOverlayParam("new");
  const closeCreate = useCloseCreate();
  const createOpen = overlay.value === "task";
  const createMounted = useMountAfterFirstOpen(createOpen);
  // True once the lazy dialog has committed (closed). Until then a requested open is "pending":
  // the trigger shows a spinner + aria-busy, and Escape cancels the open.
  const [dialogMounted, setDialogMounted] = useState(false);
  const createPending = createOpen && !dialogMounted;
  // The dialog opens from the URL (a lazy chunk, maybe after a reload), so Base UI may not know the
  // opener: name it, so Escape or Cancel returns focus to "Create task", not <body> (F-r7-062).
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
  // The KPI section sits above the tasks: hold the task list until it is known (no late shift).
  if (query.isPending || kpisQuery.isPending) {
    content = (
      <>
        {/* Same grid and card height as the loaded list (no layout shift). */}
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
        title={t`No open tasks match “${search.q}”`}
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
        {/* "KPIs to update" sits above the task filters and feed. Until it is known, the filter row
            and the task list are a separate placeholder subtree (own key): when the section
            appears, everything below it is a new node, so nothing already shown moves (CLS). */}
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
            {/* One row even at 360 px, so the first cards show without scrolling (IA-30). */}
            <div
              role="search"
              aria-label={t`Filter tasks`}
              className="grid grid-cols-[minmax(0,9rem)_minmax(0,1fr)] items-end gap-3 sm:w-fit sm:grid-cols-[11rem_18rem]"
            >
              <DueSelect current={search.due} />
              <ListSearchBox q={search.q} maxLength={200} placeholder={t`Task title`} />
            </div>
            <section key="tasks" aria-label={t`Tasks`}>
              {content}
            </section>
            {/* "My KPIs" goes below the feed and only after the tasks are shown, so it never
                moves the cards or the skeleton (CLS); hidden while it loads or when empty. */}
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
          <ReportMounted setMounted={setDialogMounted} />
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
            {...(fillAll && run
              ? {
                  onSaved: advance,
                  sequence: {
                    position: run.index + 1,
                    total: run.ids.length,
                    onSkip: advance,
                  },
                }
              : {})}
          />
        </Suspense>
      ) : null}
    </>
  );
}
