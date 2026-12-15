import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
import { getRouteApi, Link } from "@tanstack/react-router";
import { BookOpenIcon } from "lucide-react";

import type { TaskDetail } from "@/api/generated/model/taskDetail";
import { RecordActivityButton } from "@/features/audit/record-activity-sheet";
import { KnowledgeLinksSection } from "@/features/knowledge";
import { useDivisionArea } from "@/features/objectives/division-area";
import { TaskReviewPanel, TaskRevisionNotice } from "@/features/reviews";
import { TaskChecklist } from "@/features/tasks/components/task-checklist";
import {
  TaskPrimaryActions,
  useStartWorkWithTimer,
  useTaskPrimaryAvailability,
  useTaskOverflow,
} from "@/features/tasks/components/task-actions";
import { TaskDetailsSection } from "@/features/tasks/components/task-details-section";
import { isClosedStatus } from "@/features/tasks/labels";
import { isTaskId, useTask } from "@/features/tasks/queries";
import { TaskTimerControl } from "@/features/time-tracking";
import { canStartTimer } from "@/features/time-tracking/lib/trackable";
import { navigationFor } from "@/app/navigation";
import { useSession } from "@/app/session";
import { aliasAreasFor, useOriginHere, usePreviousNavArea } from "@/app/shell/use-page-title";
import { buttonVariants } from "@/components/ui/button";
import { DetailBanner } from "@/shared/detail/detail-banner";
import { DetailPage, DetailSection, type DetailCrumb } from "@/shared/detail/detail-page";
import { DetailFallback } from "@/shared/detail/detail-states";
import { DueDate } from "@/shared/display/due-date";
import { TaskParent } from "@/shared/display/task-parent";
import { taskPriorityLabels } from "@/shared/display/task-priority";
import { PicAvatars } from "@/shared/display/pic-avatars";
import { TaskStatusBadge } from "@/shared/display/task-status";
import { TaskReviewerValue } from "@/features/tasks/components/task-reviewer";
import { useFormat } from "@/shared/lib/format";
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
  const fromOwnWork = cameFrom === "/my-work" && isPic;
  const c = task.context;
  const nav = navigationFor(role, me?.permissions);
  const navHrefs = [...nav.primary, ...nav.secondary].map((i) => i.to as string);
  if (c.type === "project" && c.project_id) {
    const projectArea =
      aliasAreasFor("/projects").find((href) => navHrefs.includes(href)) ?? "/projects";
    return {
      navArea: fromOwnWork ? "/my-work" : projectArea,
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
      navArea: fromOwnWork ? "/my-work" : divisionArea.to,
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
  if (isPic) {
    return {
      navArea: "/my-work",
      crumbs: [
        {
          label: t`My work`,
          link: { to: "/my-work", search: recallListSearch("/my-work", { due: "today" as const }) },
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

function TaskBanner({ task }: { task: TaskDetail }) {
  const { t } = useLingui();
  const format = useFormat();
  if (task.status === "revision") return <TaskRevisionNotice task={task} />;
  const latest = task.reviews[0];
  if (task.status === "review" && latest?.status === "pending") {
    const when = format.dateTime(latest.submitted_at);
    const who = latest.submitted_by.name;
    return <DetailBanner>{t`Submitted ${when} by ${who}`}</DetailBanner>;
  }
  if (!isClosedStatus(task.status)) return null;
  const decided = task.reviews.find((r) => r.decided_at && r.decided_by);
  const at = decided?.decided_at ?? task.completed_at;
  const when = at ? format.dateTime(at) : null;
  const who = decided?.decided_by?.name;
  if (!when) return null;
  if (task.status === "rejected") {
    return <DetailBanner>{who ? t`Rejected ${when} by ${who}` : t`Rejected ${when}`}</DetailBanner>;
  }
  return <DetailBanner>{who ? t`Approved ${when} by ${who}` : t`Done ${when}`}</DetailBanner>;
}

function TaskLayout({ task }: { task: TaskDetail }) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const { crumbs, navArea } = useTaskCrumbs(task);
  const format = useFormat();
  const overflow = useTaskOverflow(task);
  const onTimerStarted = useStartWorkWithTimer(task);
  const hasPrimary = useTaskPrimaryAvailability(task).any;
  const { me } = useSession();
  const showsTime =
    canStartTimer(task) || (me !== null && task.assignees.some((a) => a.id === me.user.id));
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
        <span className="min-w-0 [overflow-wrap:anywhere]">
          {task.assignees.length > 0 ? (
            <span className="inline-flex min-w-0 items-center gap-1.5">
              {t`PIC`}
              <PicAvatars people={task.assignees} className="text-foreground" withName />
            </span>
          ) : (
            t`No PIC`
          )}
        </span>
      }
      primaryAction={hasPrimary ? <TaskPrimaryActions task={task} /> : undefined}
      stickyPrimaryOnPhone
      overflowActions={overflow.actions}
      banner={<TaskBanner task={task} />}
      intro={
        showsTime && !twoColumns ? (
          <TaskTimerControl task={task} part="control" {...timerProps} />
        ) : null
      }
      facts={[
        {
          label: t`Due date`,
          value: (
            <DueDate
              dueDate={task.due_date}
              closed={isClosedStatus(task.status)}
              stacked
              label={false}
            />
          ),
        },
        { label: t`Priority`, value: i18n._(taskPriorityLabels[task.priority]) },
        { label: t`Part of`, value: <TaskParent context={task.context} compact wrapName /> },
        { label: t`Reviewer`, value: <TaskReviewerValue task={task} /> },
        task.start_date
          ? {
              label: t`Start date`,
              value: (
                <span className="font-numeric tabular-nums">{format.date(task.start_date)}</span>
              ),
            }
          : null,
      ]}
      info={{
        recordId: task.id,
        createdAt: task.created_at,
        updatedAt: task.updated_at,
        facts: [{ label: t`Division`, value: task.context.division_name }],
      }}
      main={
        <>
          <TaskDetailsSection task={task} />
          <TaskChecklist task={task} />
          <TaskReviewPanel task={task} />
        </>
      }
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
        list: { label: t`Go to My work`, link: { to: "/my-work", search: { due: "today" } } },
      }}
    />
  );
}
