import { useLingui } from "@lingui/react/macro";
import { useQueryClient } from "@tanstack/react-query";
import { getRouteApi } from "@tanstack/react-router";
import { Trash2Icon } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

import { useActiveDivisionId } from "@/app/active-division";
import { useSession } from "@/app/session";
import { areasFor } from "@/app/shell/shell-model";
import { aliasAreasFor, usePreviousNavArea, useSetOwnedNavArea } from "@/app/shell/use-page-title";
import type { TaskDetail } from "@/api/generated/model/taskDetail";
import { RecordActivitySheet } from "@/features/audit/record-activity-sheet";
import { preloadTaskComments } from "@/features/collaboration";
import { useDivisionArea } from "@/features/objectives/division-area";
import { TaskDecisionBar, TaskDecisionProvider, useCanDecideTask } from "@/features/reviews";
import { DecisionAnnouncement } from "@/features/reviews/components/decision-announcement";
import {
  pressTaskPrimaryAction,
  TaskPrimaryActions,
  useTaskOverflow,
  useTaskPrimaryAvailability,
} from "@/features/tasks/components/task-actions";
import { TaskDetailMain, TaskInfo } from "@/features/tasks/components/task-detail-body";
import { TaskUploadsProvider } from "@/features/tasks/attachments/task-uploads";
import { showOnBoards } from "@/features/tasks/board/board-cache";
import { TaskBottomBar, TaskFrame } from "@/features/tasks/detail/task-frame";
import { useKeepTypingFocus } from "@/features/tasks/detail/use-keep-typing-focus";
import { useMarkdownReady } from "@/features/tasks/detail/markdown-ready";
import { TaskProperties } from "@/features/tasks/detail/task-properties";
import { TaskSkeleton } from "@/features/tasks/detail/task-skeleton";
import { TaskDeletedContext, useGoneTask, useTaskDeleted } from "@/features/tasks/detail/task-gone";
import { withoutPermissions } from "@/features/tasks/detail/task-gone-model";
import { useTaskShortcut } from "@/features/tasks/detail/use-task-shortcut";
import { TaskTitleEditor } from "@/features/tasks/inline/task-title-editor";
import { findKnownTask } from "@/features/tasks/known-task";
import { useOpenedFromBack } from "@/features/tasks/opened-from";
import { isTaskId, taskKeyOf, useTask, useTaskIdFromKey } from "@/features/tasks/queries";
import { useKeepTaskAddress } from "@/features/tasks/detail/use-keep-task-address";
import { PAGE_HEADING_ID } from "@/shared/components/page-heading-id";
import { DetailBanner } from "@/shared/detail/detail-banner";
import { DetailOverflowMenu } from "@/shared/detail/detail-actions";
import {
  useDetailBarHeight,
  useDetailDocumentTitle,
  useKeepFocusAboveBar,
  useTakeOverHeadingFocus,
} from "@/shared/detail/detail-nav";
import type { DetailCrumb } from "@/shared/detail/detail-page";
import { DetailFallback } from "@/shared/detail/detail-states";
import { useOriginCrumbs } from "@/shared/detail/origin-crumbs";
import { preloadSafeMarkdown } from "@/shared/lib/lazy-safe-markdown";
import { recallListSearch } from "@/shared/lib/list-memory";
import { UnsavedTextGuard } from "@/shared/overlays/unsaved-text-guard";

preloadSafeMarkdown();
preloadTaskComments();

const routeApi = getRouteApi("/_app/tasks/$taskId");

function useTaskCrumbs(task: TaskDetail): { crumbs: DetailCrumb[]; navArea: string } {
  const base = useContextCrumbs(task);
  if (!task.parent) return base;
  const parentCrumb: DetailCrumb = {
    label: task.parent.key,
    link: { to: "/tasks/$taskId", params: { taskId: task.parent.id } },
  };
  return { navArea: base.navArea, crumbs: [...base.crumbs, parentCrumb] };
}

function useContextCrumbs(task: TaskDetail): { crumbs: DetailCrumb[]; navArea: string } {
  const { t } = useLingui();
  const divisionArea = useDivisionArea();
  const { role, me } = useSession();
  const cameFrom = usePreviousNavArea();
  const isPic = me !== null && task.assignees.some((a) => a.id === me.user.id);
  const fromTasks = cameFrom === "/tasks";
  const c = task.context;
  const areaHrefs: string[] = areasFor(role, me).map((area) => area.to);
  if (c.type === "project" && c.project_id) {
    const projectArea =
      aliasAreasFor("/projects").find((href) => areaHrefs.includes(href)) ?? "/projects";
    return {
      navArea: fromTasks ? "/tasks" : projectArea,
      crumbs: [
        {
          label: t`Projects`,
          link: { to: "/projects", search: recallListSearch("/projects", {}) },
        },
        {
          label: c.project_name ?? t`Project`,
          link: { to: "/projects/$projectId", params: { projectId: c.project_id } },
        },
      ],
    };
  }
  if (c.type === "kpi" && c.objective_id) {
    return {
      navArea: fromTasks ? "/tasks" : divisionArea.to,
      crumbs: [
        {
          label: c.division_name || t`Division`,
          link: { to: "/division", search: { division: task.division_id } },
        },
        {
          label: c.objective_name ?? t`Objective`,
          link: { to: "/objectives/$objectiveId", params: { objectiveId: c.objective_id } },
        },
      ],
    };
  }
  if ((isPic || fromTasks) && areaHrefs.includes("/tasks")) {
    return {
      navArea: "/tasks",
      crumbs: [
        {
          label: t`Tasks`,
          link: { to: "/tasks", search: recallListSearch("/tasks", {}) },
        },
      ],
    };
  }
  const hasReviewQueue = areaHrefs.includes("/reviews");
  if (hasReviewQueue && (task.status === "review" || task.reviews.length > 0)) {
    return {
      navArea: "/reviews",
      crumbs: [
        {
          label: t`Review queue`,
          link: { to: "/reviews", search: recallListSearch("/reviews", {}) },
        },
      ],
    };
  }
  return {
    navArea: divisionArea.to,
    crumbs: [
      {
        label: c.division_name || t`Division`,
        link: { to: "/division", search: { division: task.division_id } },
      },
    ],
  };
}

function DeletedBand() {
  const { t } = useLingui();
  return (
    <div role="status" className="sticky top-(--shell-header-bar-h) z-20 mb-4">
      <DetailBanner icon={Trash2Icon}>
        <span className="font-medium text-foreground" data-task-deleted="">
          {t({ message: "Task deleted", context: "band on an open task page" })}
        </span>
      </DetailBanner>
    </div>
  );
}

function TaskLayout({ task, band }: { task: TaskDetail; band: boolean }) {
  const { t } = useLingui();
  const gone = useTaskDeleted();
  const { crumbs, navArea } = useTaskCrumbs(task);
  const hasPrimary = useTaskPrimaryAvailability(task).any;
  const deciding = useCanDecideTask(task);
  useTaskShortcut(() => {
    if (!deciding) pressTaskPrimaryAction();
  });
  useKeepTypingFocus(gone);
  const menuRef = useRef<HTMLButtonElement>(null);
  const [composerSlot, setComposerSlot] = useState<HTMLElement | null>(null);
  useDetailDocumentTitle(task.title, t`Tasks`);
  useSetOwnedNavArea(navArea);
  useTakeOverHeadingFocus(PAGE_HEADING_ID);
  useKeepFocusAboveBar(true);
  useDetailBarHeight(true);
  const openedFrom = useOpenedFromBack();
  const originBack = useOriginCrumbs(crumbs, {
    id: task.division_id,
    name: task.context.division_name,
  }).at(-1);
  const back = openedFrom ?? originBack;
  const overflow = useTaskOverflow(task, back);
  const queryClient = useQueryClient();
  useEffect(() => {
    if (!gone) showOnBoards(queryClient, task);
  }, [queryClient, task, gone]);
  return (
    <TaskFrame
      number={task.key}
      title={task.title}
      back={back}
      actions={
        <>
          {hasPrimary ? <TaskPrimaryActions task={task} /> : null}
          {gone ? null : (
            <DetailOverflowMenu actions={overflow.actions} variant="ghost" triggerRef={menuRef} />
          )}
        </>
      }
      panel={
        <div className="grid gap-4">
          <h2 className="py-1 text-sm font-semibold">{t`Properties`}</h2>
          <TaskProperties task={task} layout="panel" />
          <TaskInfo task={task} layout="panel" />
        </div>
      }
    >
      {(panelFits) => (
        <>
          {band ? <DeletedBand /> : null}
          <DecisionAnnouncement />
          <TaskDetailMain
            task={task}
            compactProperties={!panelFits}
            composerSlot={composerSlot}
            title={<TaskTitleEditor task={task} />}
          />
          <TaskBottomBar slotRef={setComposerSlot} deciding={deciding}>
            {deciding ? <TaskDecisionBar task={task} /> : null}
          </TaskBottomBar>
          {overflow.dialogs}
          <RecordActivitySheet
            type="task"
            id={task.id}
            version={task.version}
            recordName={task.title}
            finalFocus={menuRef}
          />
        </>
      )}
    </TaskFrame>
  );
}

export function TaskPage() {
  const { t } = useLingui();
  const { taskId: param } = routeApi.useParams();
  const divisionId = useActiveDivisionId();
  const byKey = useTaskIdFromKey(param, divisionId);
  const taskId = isTaskId(param) ? param : (byKey.data ?? "");
  useKeepTaskAddress(param, taskId);
  const query = useTask(taskId);
  const queryClient = useQueryClient();
  const known = findKnownTask(queryClient, param);
  const gone = useGoneTask(query.data, query.error);
  const markdownReady = useMarkdownReady();
  const task = useMemo(
    () => (query.data && gone ? withoutPermissions(query.data) : query.data),
    [query.data, gone],
  );
  if (task && isTaskId(taskId) && gone !== "revoked") {
    if (!markdownReady) return <TaskSkeleton task={known} />;
    return (
      <UnsavedTextGuard key={task.id}>
        <TaskDeletedContext value={gone !== null}>
          <TaskDecisionProvider task={task}>
            <TaskUploadsProvider task={task}>
              <TaskLayout task={task} band={gone === "deleted"} />
            </TaskUploadsProvider>
          </TaskDecisionProvider>
        </TaskDeletedContext>
      </UnsavedTextGuard>
    );
  }
  const validId = isTaskId(param) || (taskKeyOf(param) !== null && divisionId !== null);
  if (validId && !byKey.error && !query.error) return <TaskSkeleton task={known} />;
  return (
    <DetailFallback
      query={byKey.error ? byKey : query}
      validId={validId}
      objectName={t`Task`}
      errorTitle={t`Task couldn’t be loaded`}
      unavailable={{
        title: t`Task not available`,
        list: { label: t`Go to Tasks`, link: { to: "/tasks" } },
      }}
    />
  );
}
