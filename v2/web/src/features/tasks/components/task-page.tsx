// Task detail (J-S2, J-S4, UX §7.2, §18.9) on the shared DetailPage: header (status, assignee, one
// primary action, More with the edit dialogs), state banner, facts (each shown once, F-after-039),
// main (description, checklist, review history) and aside (timer, "Standards" knowledge links). Below lg the timer's
// Start/Stop sits under the key facts and only the time log stays in the Time card (F-r7-015).
import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
import { getRouteApi, Link } from "@tanstack/react-router";
import { BookOpenIcon } from "lucide-react";

import type { TaskDetail } from "@/api/generated/model/taskDetail";
import { RecordActivitySlot } from "@/features/audit/record-activity-slot";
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
import { aliasAreasFor, usePreviousNavArea } from "@/app/shell/use-page-title";
import { buttonVariants } from "@/components/ui/button";
import { DetailBanner } from "@/shared/detail/detail-banner";
import { DetailPage, DetailSection, type DetailCrumb } from "@/shared/detail/detail-page";
import { DetailFallback } from "@/shared/detail/detail-states";
import { DueDate } from "@/shared/display/due-date";
import { TaskParent } from "@/shared/display/task-parent";
import { taskPriorityLabels } from "@/shared/display/task-priority";
import { TaskStatusBadge } from "@/shared/display/task-status";
import { useFormat } from "@/shared/lib/format";
import { useMediaQuery } from "@/shared/overlays/use-media-query";

/** Tailwind `lg` (64rem): DetailBody's two columns. */
const LG_QUERY = "(min-width: 64rem)";
import { recallListSearch } from "@/shared/lib/list-memory";

const routeApi = getRouteApi("/_app/tasks/$taskId");

/**
 * Breadcrumb by hierarchy (D-19, IA-15) and the nav area that owns the task (IA-13). The assignee
 * who opened it from My work stays in My work (their task is listed there): the area shown while it
 * loads is kept, so the active nav item never switches (F-r7-044); the breadcrumb still follows
 * the hierarchy.
 */
function useTaskCrumbs(task: TaskDetail): { crumbs: DetailCrumb[]; navArea: string } {
  const { t } = useLingui();
  const divisionArea = useDivisionArea();
  const { role, me } = useSession();
  const cameFrom = usePreviousNavArea();
  const fromOwnWork = cameFrom === "/my-work" && me !== null && task.assignee_id === me.user.id;
  const c = task.context;
  const nav = navigationFor(role, me?.permissions);
  const navHrefs = [...nav.primary, ...nav.secondary].map((i) => i.to as string);
  if (c.type === "project" && c.project_id) {
    // The project's area for this role: Projects, or Overview for admins (PLAN §4, F-r6-003).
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
  // One hierarchy for objectives and their tasks (D-19): area › division › objective › task,
  // trimmed to the last three segments (IA-37), so the task shows division › objective like the
  // objective shows area › division. The KPI is a section of its objective ("Part of" fact).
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
  // A standalone task: "My work" only for its assignee (D-19). Everyone else reached it as a
  // reviewer (Review queue, when their navigation has it and the task went through review) or
  // through its division (IA-13: admins have no My work area, PLAN §4).
  if (me !== null && task.assignee_id === me.user.id) {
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

/** Closed or waiting tasks: one banner with who and when (D-27). Revision has its own notice. */
function TaskBanner({ task }: { task: TaskDetail }) {
  const { t } = useLingui();
  const format = useFormat();
  if (task.status === "revision") return <TaskRevisionNotice task={task} />;
  const latest = task.reviews[0];
  if (task.status === "review" && latest?.status === "pending") {
    const when = format.dateTime(latest.submitted_at);
    const who = latest.submitted_by.name;
    // Who and when only: the badge already says "In review" (D-27, F-r4-071).
    return <DetailBanner>{t`Submitted ${when} by ${who}`}</DetailBanner>;
  }
  if (!isClosedStatus(task.status)) return null;
  const decided = task.reviews.find((r) => r.decided_at && r.decided_by);
  const at = decided?.decided_at ?? task.completed_at;
  const when = at ? format.dateTime(at) : null;
  const who = decided?.decided_by?.name;
  // Without a date the banner would only repeat the badge (D-27): none.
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
  // Only pass the action when it renders: an empty element would leave an empty phone bar (D-23).
  const hasPrimary = useTaskPrimaryAvailability(task).any;
  const { me } = useSession();
  // Same rule as the timer slot: the assignee and anyone who may start a timer see the card; for
  // everyone else the aside is left out (no empty column).
  const showsTime = canStartTimer(task) || (me !== null && task.assignee_id === me.user.id);
  // One Start/Stop at a time (F-r7-015): in the Time card from lg; below lg under the key facts, so
  // staff start the timer without scrolling past the description and checklist (J-S3, D-24).
  const twoColumns = useMediaQuery(LG_QUERY);
  const timerProps = onTimerStarted ? { onStarted: onTimerStarted } : {};
  return (
    <DetailPage
      title={task.title}
      module={t`Tasks`}
      crumbs={crumbs}
      navArea={navArea}
      status={<TaskStatusBadge status={task.status} />}
      recordId={task.id}
      meta={
        <span className="min-w-0 [overflow-wrap:anywhere]">
          {/* Label + value, no colon (W-1, F-r4-064). */}
          {task.assignee ? (
            <>
              {t`Assignee`} <span className="text-foreground">{task.assignee.name}</span>
            </>
          ) : (
            t`Unassigned`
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
      // Each fact once (the checklist count is in its section; assignee in the header).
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
        { label: t`Part of`, value: <TaskParent context={task.context} compact /> },
        // Folded away when not set (D-3, F-r3-064).
        task.start_date
          ? {
              label: t`Start date`,
              value: (
                <span className="font-numeric tabular-nums">{format.date(task.start_date)}</span>
              ),
            }
          : null,
        { label: t`Division`, value: task.context.division_name },
      ]}
      main={
        <>
          <TaskDetailsSection task={task} />
          <TaskChecklist task={task} />
          <TaskReviewPanel task={task} />
        </>
      }
      // Audit trail for callers with `view_audit` only (api-gaps F-r4-011).
      activity={<RecordActivitySlot type="task" id={task.id} version={task.version} />}
      // The Time card: first in the aside from lg (with Start/Stop); below lg after the description
      // and checklist with the time log only (IA-30, F-r7-015; a running timer is always in the
      // shell timer bar).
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

/**
 * "Standards" (PLAN §4): knowledge linked to this task plus what it inherits from its KPI or
 * project (`related_knowledge`, ≤ 10). Link/unlink direct links with `can_link_knowledge` (the
 * assignee may link to their own task). The division's knowledge stays one click away.
 */
function TaskKnowledgeSection({ task }: { task: TaskDetail }) {
  const { t } = useLingui();
  const division = task.context.division_name;
  const linkClass = buttonVariants({ variant: "link", className: "h-auto px-0 py-1 min-h-6" });
  return (
    <KnowledgeLinksSection
      targetType="task"
      targetId={task.id}
      links={task.related_knowledge}
      canLink={task.permissions?.can_link_knowledge === true}
      divisionId={task.division_id}
      title={t`Standards`}
      card
      headingId="task-knowledge-heading"
      footer={
        <Link to="/knowledge" search={{ division_id: task.division_id }} className={linkClass}>
          <BookOpenIcon aria-hidden="true" data-icon="inline-start" />
          <span className="[overflow-wrap:anywhere] whitespace-normal">
            {t`All knowledge in ${division}`}
          </span>
        </Link>
      }
    />
  );
}

/** Task detail: one column on phones (aside below main), content + aside from lg. */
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
