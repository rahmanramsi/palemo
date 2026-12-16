import { useLingui } from "@lingui/react/macro";
import { getRouteApi, Link } from "@tanstack/react-router";
import { BookOpenIcon } from "lucide-react";

import type { TaskDetail } from "@/api/generated/model/taskDetail";
import { RecordActivityButton } from "@/features/audit/record-activity-sheet";
import { KnowledgeLinksSection } from "@/features/knowledge";
import { useDivisionArea } from "@/features/objectives/division-area";
import {
  TaskPrimaryActions,
  useStartWorkWithTimer,
  useTaskPrimaryAvailability,
  useTaskOverflow,
} from "@/features/tasks/components/task-actions";
import {
  TaskBanner,
  TaskDetailMain,
  TaskLabelsRow,
  TaskPicMeta,
  showsTaskLabels,
  useShowsTaskTime,
  useTaskFacts,
} from "@/features/tasks/components/task-detail-body";
import { TaskRecurrenceValue } from "@/features/tasks/components/task-recurrence-line";
import { isTaskId, useTask } from "@/features/tasks/queries";
import { TaskTimerControl } from "@/features/time-tracking";
import { navigationFor } from "@/app/navigation";
import { useSession } from "@/app/session";
import { aliasAreasFor, useOriginHere, usePreviousNavArea } from "@/app/shell/use-page-title";
import { buttonVariants } from "@/components/ui/button";
import { DetailPage, DetailSection, type DetailCrumb } from "@/shared/detail/detail-page";
import { DetailFallback } from "@/shared/detail/detail-states";
import { TaskStatusBadge } from "@/shared/display/task-status";
import { useMediaQuery } from "@/shared/overlays/use-media-query";

const LG_QUERY = "(min-width: 64rem)";
import { recallListSearch } from "@/shared/lib/list-memory";

const routeApi = getRouteApi("/_app/tasks/$taskId");

function useTaskCrumbs(task: TaskDetail): { crumbs: DetailCrumb[]; navArea: string } {
  const { t } = useLingui();
  const divisionArea = useDivisionArea();
  const { role, me } = useSession();
  const cameFrom = usePreviousNavArea();
  const isPic = me !== null && task.assignees.some((a) => a.id === me.user.id);
  const fromTasks = cameFrom === "/tasks";
  const c = task.context;
  const nav = navigationFor(role, me?.permissions);
  const navHrefs = [...nav.primary, ...nav.secondary].map((i) => i.to as string);
  if (c.type === "project" && c.project_id) {
    const projectArea =
      aliasAreasFor("/projects").find((href) => navHrefs.includes(href)) ?? "/projects";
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
  if ((isPic || fromTasks) && navHrefs.includes("/tasks")) {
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
  const hasReviewQueue = navHrefs.includes("/reviews");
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

function TaskLayout({ task }: { task: TaskDetail }) {
  const { t } = useLingui();
  const { crumbs, navArea } = useTaskCrumbs(task);
  const overflow = useTaskOverflow(task);
  const onTimerStarted = useStartWorkWithTimer(task);
  const hasPrimary = useTaskPrimaryAvailability(task).any;
  const showsTime = useShowsTaskTime(task);
  const facts = useTaskFacts(task);
  const twoColumns = useMediaQuery(LG_QUERY);
  const timerProps = onTimerStarted ? { onStarted: onTimerStarted } : {};
  return (
    <DetailPage
      title={task.title}
      module={t`Tasks`}
      crumbs={crumbs}
      navArea={navArea}
      originDivision={{ id: task.division_id, name: task.context.division_name }}
      status={<TaskStatusBadge status={task.status} />}
      meta={
        <>
          <TaskPicMeta task={task} />
          {task.recurrence ? <TaskRecurrenceValue recurrence={task.recurrence} /> : null}
        </>
      }
      context={showsTaskLabels(task) ? <TaskLabelsRow task={task} /> : undefined}
      primaryAction={hasPrimary ? <TaskPrimaryActions task={task} /> : undefined}
      stickyPrimaryOnPhone
      overflowActions={overflow.actions}
      banner={<TaskBanner task={task} />}
      intro={
        showsTime && !twoColumns ? (
          <TaskTimerControl task={task} part="control" {...timerProps} />
        ) : null
      }
      facts={facts}
      info={{
        recordId: task.id,
        createdAt: task.created_at,
        updatedAt: task.updated_at,
        facts: [{ label: t`Division`, value: task.context.division_name }],
      }}
      main={<TaskDetailMain task={task} />}
      activity={
        <RecordActivityButton
          type="task"
          id={task.id}
          version={task.version}
          recordName={task.title}
        />
      }
      asideTop={
        showsTime ? (
          <DetailSection id="task-time-heading" title={t`Time`} card>
            <TaskTimerControl task={task} part={twoColumns ? "all" : "log"} {...timerProps} />
          </DetailSection>
        ) : null
      }
      aside={<TaskKnowledgeSection task={task} />}
    >
      {overflow.dialogs}
    </DetailPage>
  );
}

function TaskKnowledgeSection({ task }: { task: TaskDetail }) {
  const { t } = useLingui();
  const division = task.context.division_name;
  const linkClass = buttonVariants({ variant: "link", className: "h-auto px-0 py-1 min-h-6" });
  const from = useOriginHere();
  return (
    <KnowledgeLinksSection
      targetType="task"
      targetId={task.id}
      links={task.related_knowledge}
      canLink={task.permissions?.can_link_knowledge === true}
      divisionId={task.division_id}
      title={t`Standards`}
      card={task.related_knowledge.length > 0}
      headingId="task-knowledge-heading"
      footer={
        <Link
          to="/knowledge"
          search={{ division_id: task.division_id, ...(from ? { from } : {}) }}
          className={linkClass}
        >
          <BookOpenIcon aria-hidden="true" data-icon="inline-start" />
          <span className="[overflow-wrap:anywhere] whitespace-normal">
            {t`All knowledge in ${division}`}
          </span>
        </Link>
      }
    />
  );
}

export function TaskPage() {
  const { t } = useLingui();
  const { taskId } = routeApi.useParams();
  const query = useTask(taskId);
  if (query.data && isTaskId(taskId)) return <TaskLayout task={query.data} />;
  return (
    <DetailFallback
      actions="menu-on-phone"
      query={query}
      validId={isTaskId(taskId)}
      objectName={t`Task`}
      errorTitle={t`Task couldn’t be loaded`}
      facts={5}
      unavailable={{
        title: t`Task not available`,
        list: { label: t`Go to Tasks`, link: { to: "/tasks" } },
      }}
    />
  );
}
