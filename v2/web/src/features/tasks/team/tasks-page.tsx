import { useLingui } from "@lingui/react/macro";
import { getRouteApi, useNavigate, useRouter } from "@tanstack/react-router";
import { Loader2Icon, PlusIcon } from "lucide-react";
import { Suspense, useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";

import { useListPeople } from "@/api/generated/endpoints/users/users";
import { NotFound } from "@/app/access-pages";
import { useActiveDivisionId } from "@/app/active-division";
import { useSession } from "@/app/session";
import { useRoleHasArea } from "@/app/shell/use-page-title";
import { Button } from "@/components/ui/button";
import { useKpisToUpdate } from "@/features/objectives/kpi-list-queries";
import type { BoardBarDialog } from "@/features/tasks/board/board-model";
import { TaskBoardView } from "@/features/tasks/board/board-view";
import { useDivisionLabels } from "@/features/tasks/labels/queries";
import { RecurringSeriesDialogs } from "@/features/tasks/recurring/recurring-series-dialogs";
import {
  LabelFilterField,
  PicFilterField,
  ProjectFilterField,
  useLabelName,
  usePicName,
  useProjectName,
} from "@/features/tasks/filters/filter-fields";
import {
  DueFilterField,
  TaskFilterButton,
  taskDueLabels,
} from "@/features/tasks/filters/task-filter-bar";
import { KpiButton, TaskBoardMenu, TaskViewPicker } from "@/features/tasks/team/tasks-bar";
import { lockedFilterKeys, workViewFilters, workViewOf } from "@/features/tasks/work-views/model";
import { PAGE_HEADING_ID } from "@/shared/components/page";
import { PageHeaderLead } from "@/shared/components/page-header-lead";
import { FilterChips, type FilterChip } from "@/shared/data-table/filter-chips";
import { ListSearchBox } from "@/shared/data-table/list-search-box";
import { lazyWithRetry } from "@/shared/lib/lazy";
import { useRememberListSearch } from "@/shared/lib/list-memory";
import {
  skipNextDiscardGuard,
  useMountAfterFirstOpen,
  useOverlayParam,
} from "@/shared/overlays/use-overlay-param";

const CreateTaskDialog = lazyWithRetry(() => import("@/shared/tasks/create-task-dialog"));
const preloadCreateTask = () => void CreateTaskDialog.preload();

const PEOPLE_LIMIT = 100;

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
  const { t, i18n } = useLingui();
  const search = routeApi.useSearch();
  useRememberListSearch();
  const divisionId = useActiveDivisionId() ?? "";
  const labelDivisionIds = divisionId ? [divisionId] : [];
  const people = useListPeople(
    { limit: PEOPLE_LIMIT, division_id: divisionId },
    { query: { enabled: Boolean(divisionId) } },
  );
  const peopleList = people.data?.items ?? [];
  const picName = usePicName(search.pic, peopleList);
  const labelName = useLabelName(labelDivisionIds, search.label);
  const projectName = useProjectName(search.project, divisionId);
  const view = workViewOf(search.view);
  const picLocked = lockedFilterKeys(view).includes("pic");
  const chips: FilterChip[] = [
    ...(search.due ? [{ key: "due", name: t`Due`, value: i18n._(taskDueLabels[search.due]) }] : []),
    ...(search.pic && !picLocked
      ? [{ key: "pic", name: t`PIC`, value: picName ?? t`Unknown` }]
      : []),
    ...(search.label ? [{ key: "label", name: t`Label`, value: labelName ?? t`Unknown` }] : []),
    ...(search.project
      ? [{ key: "project", name: t`Project`, value: projectName ?? t`Unknown` }]
      : []),
  ];
  const kpisQuery = useKpisToUpdate();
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
  useIdlePreload();
  useEffect(() => {
    if (!createPending) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeCreate();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [createPending, closeCreate]);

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

  return (
    <>
      <h1 id={PAGE_HEADING_ID} tabIndex={-1} className="sr-only">
        {t`Tasks`}
      </h1>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
        <div role="search" aria-label={t`Filter tasks`} className="grid gap-2" data-task-filters="">
          <div className="flex flex-wrap items-end gap-2" data-board-toolbar="">
            <PageHeaderLead />
            <TaskViewPicker view={view} />
            <TaskFilterButton
              count={chips.length}
              panel={
                <>
                  <DueFilterField value={search.due} />
                  {picLocked ? null : <PicFilterField value={search.pic} people={peopleList} />}
                  {labelDivisionIds.length > 0 ? (
                    <LabelFilterField divisionIds={labelDivisionIds} value={search.label} />
                  ) : null}
                  <ProjectFilterField value={search.project} divisionId={divisionId} />
                </>
              }
            />
            <ListSearchBox
              q={search.q}
              maxLength={200}
              placeholder={t`Title or number`}
              className="grid min-w-0 flex-1 basis-48 gap-1.5 sm:max-w-xs"
            />
            <div className="ms-auto flex shrink-0 items-center gap-2">
              <KpiButton
                count={kpisQuery.data?.items.length ?? 0}
                more={Boolean(kpisQuery.data?.next_cursor)}
              />
              <TaskBoardMenu
                showRejected={search.rejected === "show"}
                canManageLabels={labels.data?.can_manage === true}
                onDialog={setBoardDialog}
                onRecurring={() => {
                  setRecurringMounted(true);
                  setRecurringOpen(true);
                }}
              />
              {newTaskButton}
            </div>
          </div>
          <FilterChips chips={chips} />
        </div>
        <section aria-label={t`Tasks`}>
          <TaskBoardView
            key={divisionId}
            scope={{ division_id: divisionId }}
            label={t`Tasks`}
            showRejected={search.rejected === "show"}
            highlight
            bar={{ dialog: boardDialog, onClose: () => setBoardDialog(null) }}
            filters={workViewFilters(
              view,
              {
                q: search.q,
                due: search.due,
                pic: search.pic,
                label: search.label,
                project: search.project,
              },
              viewerId,
            )}
          />
        </section>
      </div>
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
            parent={{ kind: "standalone", divisionId: divisionId || undefined }}
          />
        </Suspense>
      ) : null}
    </>
  );
}
