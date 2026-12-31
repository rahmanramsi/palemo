import { useLingui } from "@lingui/react/macro";
import { getRouteApi, useNavigate, useRouter } from "@tanstack/react-router";
import { PlusIcon } from "lucide-react";
import { Suspense, useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";

import { useListPeople } from "@/api/generated/endpoints/users/users";
import { NotFound } from "@/app/access-pages";
import { useActiveDivisionId } from "@/app/active-division";
import { useSession } from "@/app/session";
import { useRoleHasArea } from "@/app/shell/use-page-title";
import { Button } from "@/components/ui/button";
import { BoardDialogs } from "@/features/tasks/board/board-dialogs";
import { TaskBoardMenu } from "@/features/tasks/board/board-menu";
import type { BoardBarDialog } from "@/features/tasks/board/board-model";
import { preloadTaskBoard, TaskBoardView } from "@/features/tasks/board/board-view";
import { ViewTabs } from "@/features/tasks/board/view-tabs";
import { chosenDay } from "@/features/tasks/calendar/calendar-dates";
import { preloadTaskCalendar, TaskCalendarView } from "@/features/tasks/calendar/calendar-view";
import {
  LabelFilterField,
  PicFilterField,
  ProjectFilterField,
} from "@/features/tasks/filters/filter-fields";
import {
  DueFilterField,
  TaskFilterButton,
  taskFilterKeys,
  type TaskFilterPanel,
} from "@/features/tasks/filters/task-filter-bar";
import { useDivisionLabels } from "@/features/tasks/labels/queries";
import { RecurringSeriesDialogs } from "@/features/tasks/recurring/recurring-series-dialogs";
import TaskList from "@/features/tasks/team/task-list";
import {
  noteShownMode,
  switchedModeSearch,
  taskModeValues,
  type TaskMode,
} from "@/features/tasks/team/task-view-mode";
import { useNarrowBar } from "@/features/tasks/team/use-narrow-bar";
import { useTaskPageKeys } from "@/features/tasks/team/use-task-page-keys";
import { useWorkViewLabels } from "@/features/tasks/work-views/labels";
import { lockedFilterKeys, workViewFilters, workViewOf } from "@/features/tasks/work-views/model";
import { PageFrame } from "@/shared/components/page-frame";
import { ListSearchBox } from "@/shared/data-table/list-search-box";
import { lazyWithRetry } from "@/shared/lib/lazy";
import { todayInZone, useOrgTimeZone } from "@/shared/lib/org-date";
import { useRememberListSearch } from "@/shared/lib/list-memory";
import { useIsMobile } from "@/shared/overlays/use-media-query";
import {
  skipNextDiscardGuard,
  useMountAfterFirstOpen,
  useOverlayParam,
} from "@/shared/overlays/use-overlay-param";

const CreateTaskDialog = lazyWithRetry(() => import("@/shared/tasks/create-task-dialog"));
const preloadCreateTask = () => void CreateTaskDialog.preload();

const PEOPLE_LIMIT = 100;
const TASK_SEARCH_MAX_LENGTH = 200;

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

const modeIntents = { board: preloadTaskBoard, calendar: preloadTaskCalendar };

const routeApi = getRouteApi("/_app/tasks/");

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
      search: (prev) => ({ ...prev, new: undefined }),
      replace: true,
      resetScroll: false,
    });
  };
}

export function TasksPage() {
  const inNav = useRoleHasArea("/tasks");
  const activeDivisionId = useActiveDivisionId();
  const viewerId = useSession().me?.user.id;
  if (!inNav || !activeDivisionId || !viewerId) return <NotFound embedded />;
  return <TasksContent viewerId={viewerId} />;
}

function TasksContent({ viewerId }: { viewerId: string }) {
  const { t } = useLingui();
  const search = routeApi.useSearch();
  useRememberListSearch();
  const divisionId = useActiveDivisionId() ?? "";
  const people = useListPeople(
    { limit: PEOPLE_LIMIT, division_id: divisionId },
    { query: { enabled: Boolean(divisionId) } },
  );
  const peopleList = people.data?.items ?? [];
  const view = workViewOf(search.view);
  const viewLabels = useWorkViewLabels();
  const mode: TaskMode = search.mode ?? "board";
  useEffect(() => noteShownMode(mode), [mode]);
  const picLocked = lockedFilterKeys(view).includes("pic");
  const phone = useIsMobile();
  const labels = useDivisionLabels(divisionId || undefined);
  const [boardDialog, setBoardDialog] = useState<BoardBarDialog | null>(null);
  const [recurringOpen, setRecurringOpen] = useState(false);
  const [recurringMounted, setRecurringMounted] = useState(false);
  const overlay = useOverlayParam("new");
  const closeCreate = useCloseCreate();
  const createOpen = overlay.value === "task";
  const createMounted = useMountAfterFirstOpen(createOpen);
  const [dialogMounted, setDialogMounted] = useState(false);
  const createPending = createOpen && !dialogMounted;
  const createButtonRef = useRef<HTMLButtonElement>(null);
  const searchRef = useRef<HTMLDivElement>(null);
  const filterInMenu = useNarrowBar(searchRef) || phone;
  useIdlePreload();
  useEffect(() => {
    if (!createPending) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeCreate();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [createPending, closeCreate]);

  const openCreate = () => {
    if (!createOpen) overlay.open("task");
  };
  useTaskPageKeys({
    onCreate: openCreate,
    onSearch: () => searchRef.current?.querySelector("input")?.focus(),
  });

  const inCalendar = mode === "calendar";
  const today = todayInZone(useOrgTimeZone());
  const filterKeys = inCalendar ? taskFilterKeys.filter((key) => key !== "due") : taskFilterKeys;
  const filter: TaskFilterPanel = {
    count: filterKeys.filter((key) => search[key] && !(key === "pic" && picLocked)).length,
    clearKeys: filterKeys,
    panel: (
      <>
        {inCalendar ? null : <DueFilterField value={search.due} />}
        {picLocked ? null : <PicFilterField value={search.pic} people={peopleList} />}
        {divisionId ? <LabelFilterField divisionIds={[divisionId]} value={search.label} /> : null}
        <ProjectFilterField value={search.project} divisionId={divisionId} />
      </>
    ),
  };
  const filters = workViewFilters(
    view,
    {
      q: search.q,
      due: search.due,
      pic: search.pic,
      label: search.label,
      project: search.project,
    },
    viewerId,
  );
  const bar = { dialog: boardDialog, onClose: () => setBoardDialog(null) };
  const showRejected = search.rejected === "show";
  const title = viewLabels[view];

  const createButton = (
    <Button
      ref={createButtonRef}
      onClick={openCreate}
      onPointerEnter={preloadCreateTask}
      onPointerDown={preloadCreateTask}
      onFocus={preloadCreateTask}
      aria-busy={createPending || undefined}
      aria-keyshortcuts="C"
      className={phone ? "pointer-events-auto h-12 rounded-full px-5 shadow-lg" : "shrink-0"}
      data-task-create=""
    >
      <PlusIcon aria-hidden="true" data-icon="inline-start" />
      {t`Create task`}
    </Button>
  );

  return (
    <PageFrame
      title={title}
      {...(phone ? {} : { crumbs: [{ label: t`Tasks`, link: { to: "/tasks" as const } }] })}
      body={inCalendar ? "fill" : "page"}
      bodyClassName={
        inCalendar
          ? "pt-3 md:px-4 md:pb-4"
          : "gap-0 pt-3 pb-4 max-md:pt-2 max-md:pb-[calc(var(--shell-bottom-h)+5rem)] md:pb-4"
      }
      controls={
        <div
          ref={searchRef}
          role="search"
          aria-label={t`Filter tasks`}
          className="flex min-w-0 items-center gap-2 flex-wrap max-md:w-[calc(100vw-1.5rem)] justify-end"
          data-task-filters=""
        >
          <ListSearchBox
            q={search.q}
            maxLength={TASK_SEARCH_MAX_LENGTH}
            placeholder={filterInMenu ? t`Search` : t`Title or number`}
            className="grid min-w-0 max-md:flex-1 max-md:basis-24 md:w-36 md:shrink-0 lg:w-44 xl:w-52"
          />
          {filterInMenu ? null : <TaskFilterButton {...filter} />}
          <ViewTabs
            view={mode}
            order={taskModeValues}
            searchFor={switchedModeSearch}
            intents={modeIntents}
            iconsOnly={phone}
          />
          <TaskBoardMenu
            showRejected={inCalendar ? undefined : showRejected}
            canManageLabels={labels.data?.can_manage === true}
            filter={filterInMenu ? filter : undefined}
            onDialog={setBoardDialog}
            onRecurring={() => {
              setRecurringMounted(true);
              setRecurringOpen(true);
            }}
          />
        </div>
      }
      actions={phone ? null : createButton}
      after={
        <>
          {phone ? (
            <div
              data-sticky-footer=""
              className="pointer-events-none fixed right-4 bottom-[calc(var(--shell-bottom-h)+1rem)] z-20"
            >
              {createButton}
            </div>
          ) : null}
          {recurringMounted ? (
            <RecurringSeriesDialogs
              open={recurringOpen}
              onOpenChange={setRecurringOpen}
              params={{
                division_id: divisionId,
                ...(search.project ? { project_id: search.project } : {}),
              }}
            />
          ) : null}
          {createMounted ? (
            <Suspense fallback={null}>
              <ReportMountedNextFrameSoFirstOpenRunsEnterTransition setMounted={setDialogMounted} />
              <CreateTaskDialog
                open={createOpen && dialogMounted}
                onClose={closeCreate}
                finalFocus={createButtonRef}
                dueDate={phone && inCalendar ? chosenDay(search, today) : undefined}
                parent={{ kind: "standalone", divisionId: divisionId || undefined }}
              />
            </Suspense>
          ) : null}
        </>
      }
    >
      <section
        aria-label={title}
        className={inCalendar ? "flex min-h-0 flex-1 flex-col" : undefined}
      >
        {mode === "board" ? (
          <TaskBoardView
            key={divisionId}
            scope={{ division_id: divisionId }}
            label={title}
            showRejected={showRejected}
            bar={bar}
            filters={filters}
          />
        ) : (
          <>
            {inCalendar ? (
              <TaskCalendarView
                key={divisionId}
                divisionId={divisionId}
                filters={filters}
                view={view}
              />
            ) : (
              <TaskList
                key={divisionId}
                divisionId={divisionId}
                filters={filters}
                view={view}
                showRejected={showRejected}
              />
            )}
            <BoardDialogs
              bar={bar}
              scope={{ division_id: divisionId }}
              filters={filters}
              divisionId={divisionId}
            />
          </>
        )}
      </section>
    </PageFrame>
  );
}
