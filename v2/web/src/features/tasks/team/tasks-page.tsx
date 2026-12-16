import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import { getRouteApi, Link, useNavigate, useRouter } from "@tanstack/react-router";
import { Loader2Icon, PlusIcon, UserCheckIcon } from "lucide-react";
import { Suspense, useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";

import { useListPeople } from "@/api/generated/endpoints/users/users";
import { NotFound } from "@/app/access-pages";
import { useSession } from "@/app/session";
import { useRoleHasArea } from "@/app/shell/use-page-title";
import { Button } from "@/components/ui/button";
import { orderKpisToUpdate } from "@/features/my-kpis/components/kpis-to-update";
import { useKpisToUpdate } from "@/features/objectives/kpi-list-queries";
import { TaskBoardView } from "@/features/tasks/board/board-view";
import { RecurringSeriesButton } from "@/features/tasks/recurring/recurring-series-button";
import {
  DivisionFilterField,
  LabelFilterField,
  PicFilterField,
  ProjectFilterField,
  useLabelName,
  usePicName,
  useProjectName,
} from "@/features/tasks/filters/filter-fields";
import {
  DueFilterField,
  TaskFilterBar,
  type FilterChip,
} from "@/features/tasks/filters/task-filter-bar";
import { KPI_REMINDER_MIN_H, KpiReminder } from "@/features/tasks/team/kpi-reminder";
import { SkeletonBlock } from "@/shared/async/skeletons";
import { PageHeader } from "@/shared/components/page";
import { lazyWithRetry } from "@/shared/lib/lazy";
import { useRememberListSearch } from "@/shared/lib/list-memory";
import { cn } from "@/shared/lib/utils";
import { useDivisionLookup } from "@/shared/lookups/divisions";
import {
  skipNextDiscardGuard,
  useMountAfterFirstOpen,
  useOverlayParam,
} from "@/shared/overlays/use-overlay-param";

const CreateTaskDialog = lazyWithRetry(() => import("@/shared/tasks/create-task-dialog"));
const preloadCreateTask = () => void CreateTaskDialog.preload();

const PEOPLE_LIMIT = 100;
const title = msg`Tasks`;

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
      search: (prev) => ({ ...prev, new: undefined, division_id: undefined }),
      replace: true,
      resetScroll: false,
    });
  };
}

function AssignedToMeToggle({ meId, pressed }: { meId: string; pressed: boolean }) {
  const { t } = useLingui();
  return (
    <Link
      to="."
      search={(prev: Record<string, unknown>) => ({ ...prev, pic: pressed ? undefined : meId })}
      resetScroll={false}
      replace
      aria-pressed={pressed}
      className={cn(
        "inline-flex h-9 items-center gap-1.5 rounded-md border px-3 text-sm font-medium pointer-coarse:h-11",
        pressed
          ? "bg-accent text-accent-foreground"
          : "text-muted-foreground hover:text-foreground",
      )}
      data-task-mine=""
    >
      <UserCheckIcon aria-hidden="true" className="size-4" />
      {t`Assigned to me`}
    </Link>
  );
}

export function TasksPage() {
  const inNav = useRoleHasArea("/tasks");
  if (!inNav) return <NotFound embedded />;
  return <TasksContent />;
}

function TasksContent() {
  const { t } = useLingui();
  const search = routeApi.useSearch();
  useRememberListSearch();
  const { me } = useSession();
  const ownDivisionIds = me
    ? [...new Set([...me.member_division_ids, ...me.supervised_division_ids])]
    : [];
  const divisions = useDivisionLookup();
  const divisionOptions = divisions.data?.options ?? [];
  const labelDivisionIds = search.division ? [search.division] : ownDivisionIds;
  const peopleDivision =
    search.division ?? (ownDivisionIds.length === 1 ? ownDivisionIds[0] : undefined);
  const people = useListPeople({
    limit: PEOPLE_LIMIT,
    ...(peopleDivision ? { division_id: peopleDivision } : {}),
  });
  const peopleList = people.data?.items ?? [];
  const picName = usePicName(search.pic, peopleList);
  const labelName = useLabelName(labelDivisionIds, search.label);
  const projectName = useProjectName(search.project);
  const divisionName = search.division
    ? divisions.data?.byId.get(search.division)?.name
    : undefined;
  const chips: FilterChip[] = [
    ...(search.pic ? [{ key: "pic", name: t`PIC`, value: picName ?? t`Unknown` }] : []),
    ...(search.label ? [{ key: "label", name: t`Label`, value: labelName ?? t`Unknown` }] : []),
    ...(search.project
      ? [{ key: "project", name: t`Project`, value: projectName ?? t`Unknown` }]
      : []),
    ...(search.division
      ? [{ key: "division", name: t`Division`, value: divisionName ?? t`Unknown` }]
      : []),
  ];
  const kpisQuery = useKpisToUpdate();
  const kpiRows = orderKpisToUpdate(kpisQuery.data?.items ?? []);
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
      <PageHeader
        title={title}
        actions={
          <>
            <RecurringSeriesButton
              params={{
                ...(search.division ? { division_id: search.division } : {}),
                ...(search.project ? { project_id: search.project } : {}),
              }}
            />
            {newTaskButton}
          </>
        }
      />
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
        {kpisQuery.isPending ? (
          <SkeletonBlock className={cn("w-full rounded-xl", KPI_REMINDER_MIN_H)} />
        ) : (
          <KpiReminder items={kpiRows} />
        )}
        <TaskFilterBar
          label={t`Filter tasks`}
          q={search.q}
          leading={
            <>
              {me ? (
                <AssignedToMeToggle meId={me.user.id} pressed={search.pic === me.user.id} />
              ) : null}
              <div className="grid w-[min(11rem,100%)]">
                <DueFilterField value={search.due} />
              </div>
            </>
          }
          panel={
            <>
              <PicFilterField value={search.pic} people={peopleList} />
              {labelDivisionIds.length > 0 ? (
                <LabelFilterField divisionIds={labelDivisionIds} value={search.label} />
              ) : null}
              <ProjectFilterField value={search.project} />
              {divisionOptions.length > 1 ? (
                <DivisionFilterField value={search.division} options={divisionOptions} />
              ) : null}
            </>
          }
          chips={chips}
        />
        <section aria-label={t`Tasks`}>
          <TaskBoardView
            scope={search.division ? { division_id: search.division } : {}}
            label={t`Tasks`}
            showRejected={search.rejected === "show"}
            filters={{
              q: search.q,
              due: search.due,
              pic: search.pic,
              label: search.label,
              project: search.project,
            }}
          />
        </section>
      </div>
      {createMounted ? (
        <Suspense fallback={null}>
          <ReportMountedNextFrameSoFirstOpenRunsEnterTransition setMounted={setDialogMounted} />
          <CreateTaskDialog
            open={createOpen && dialogMounted}
            onClose={closeCreate}
            finalFocus={createButtonRef}
            parent={{ kind: "standalone", divisionId: search.division_id ?? search.division }}
          />
        </Suspense>
      ) : null}
    </>
  );
}
