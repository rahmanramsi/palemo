// Route `/projects/$projectId` on the shared DetailPage (UX §18.9): header (status, division, Edit +
// More: complete / reopen / cancel / make active / delete), state banner, key facts (dates,
// progress, tasks; risk next to the status), main column: tasks (first 10 + "View all", F-r4-012)
// then the description; aside (people, linked knowledge, details). "Edit project" opens its route (/projects/$id/edit);
// overlays are URL-driven (`people=edit`, `new=task`) and lazy-loaded. Activity: the project's
// audit trail for callers with `view_audit` only (no per-record history for other roles yet,
// api-gaps F-r4-011).
import { useLingui } from "@lingui/react/macro";
import { Link, Navigate } from "@tanstack/react-router";
import {
  CircleCheckIcon,
  PencilIcon,
  PlusIcon,
  RotateCcwIcon,
  Trash2Icon,
  UsersIcon,
  XCircleIcon,
} from "lucide-react";
import { Suspense, useState } from "react";

import { lazyWithRetry } from "@/shared/lib/lazy";
import type { ProjectDetail } from "@/api/generated/model/projectDetail";
import { Button, buttonVariants } from "@/components/ui/button";
import { RecordActivitySlot } from "@/features/audit/record-activity-slot";
import { KnowledgeLinksSection } from "@/features/knowledge";
import { useProjectAccess } from "@/features/projects/access";
import {
  DateRange,
  DivisionName,
  ProjectStatusBadge,
  TaskCount,
} from "@/features/projects/components/project-cells";
import {
  ProjectBanner,
  ProjectDescription,
  ProjectDetailsCard,
} from "@/features/projects/components/project-overview";
import { ProjectPeopleSection } from "@/features/projects/components/project-people-section";
import type { ProjectStatusAction } from "@/features/projects/components/project-status-dialog";
import { ProjectTasksSection } from "@/features/projects/components/project-tasks-section";
import { projectRoute, usePrefetchProjectTasks, useProject } from "@/features/projects/queries";
import type { DetailAction } from "@/shared/detail/detail-actions";
import { isRecordId } from "@/shared/detail/detail-nav";
import { DetailOwner } from "@/shared/detail/detail-owner-meta";
import { DetailPage } from "@/shared/detail/detail-page";
import { DetailFallback } from "@/shared/detail/detail-states";
import { usePermissions } from "@/shared/lib/permissions";
import { ProgressBar } from "@/shared/display/progress-bar";
import { RiskHelp } from "@/shared/display/risk-help";
import { RiskBadge } from "@/shared/display/status-badge";
import { useFormat } from "@/shared/lib/format";
import { useRecordDivisionLookup } from "@/shared/lookups/divisions";
import { useMountAfterFirstOpen, useOverlayParam } from "@/shared/overlays/use-overlay-param";
import { useLegacySearchParam } from "@/shared/lib/legacy-search";
import { recallListSearch } from "@/shared/lib/list-memory";

const ProjectPeopleSheet = lazyWithRetry(
  () => import("@/features/projects/components/project-people-sheet"),
);
const CreateTaskDialog = lazyWithRetry(() => import("@/shared/tasks/create-task-dialog"));
const ProjectStatusDialog = lazyWithRetry(
  () => import("@/features/projects/components/project-status-dialog"),
);

function ProjectView({ project }: { project: ProjectDetail }) {
  const { t } = useLingui();
  const search = projectRoute.useSearch();
  const access = useProjectAccess();
  // Includes an archived division (not in the shared lookup), read by id.
  const divisions = useRecordDivisionLookup(project.division_id);
  const active = project.status === "active";
  // Display only: the API decides (403 is shown in the dialogs). All from `project.permissions`.
  const canManage = access.canManage(project);
  const canEdit = canManage && active;
  const canEditPeople = access.canManagePeople(project) && active;
  const canAddTask = active && access.canCreateTasks(project);
  const canDelete = access.canDelete(project);
  const canComplete = active && access.canComplete(project);
  const canReopen = project.status === "completed" && access.canReopen(project);

  const people = useOverlayParam("people");
  const peopleOpen = canEditPeople && people.value === "edit";
  const peopleMounted = useMountAfterFirstOpen(peopleOpen);
  const newTask = useOverlayParam("new");
  const taskOpen = canAddTask && newTask.value === "task";
  const taskMounted = useMountAfterFirstOpen(taskOpen);

  // Confirmations are not URL-driven (UX §8.2); `seq` remounts the dialog per opening.
  const [action, setAction] = useState<{ kind: ProjectStatusAction; seq: number } | null>(null);
  const [actionOpen, setActionOpen] = useState(false);
  const confirm = (kind: ProjectStatusAction) => {
    setAction((prev) => ({ kind, seq: (prev?.seq ?? 0) + 1 }));
    setActionOpen(true);
  };

  // "More" in priority order (D-1). Delete is listed only for a role that may delete; while the
  // project has tasks it stays disabled with the reason (the API answers 409 project_has_tasks).
  const more: DetailAction[] = [];
  if (canComplete) {
    more.push({
      id: "complete",
      label: t`Complete project`,
      icon: CircleCheckIcon,
      onSelect: () => confirm("complete"),
    });
  }
  if (canReopen) {
    more.push({
      id: "reopen",
      label: t`Reopen project`,
      icon: RotateCcwIcon,
      onSelect: () => confirm("reopen"),
    });
  }
  if (canManage && active) {
    more.push({
      id: "cancel",
      label: t`Cancel project`,
      icon: XCircleIcon,
      destructive: true,
      onSelect: () => confirm("cancel"),
    });
  }
  if (canManage && project.status === "cancelled") {
    more.push({
      id: "reactivate",
      label: t`Reactivate project`,
      icon: RotateCcwIcon,
      onSelect: () => confirm("reactivate"),
    });
  }
  if (canDelete && project.status !== "completed") {
    more.push({
      id: "delete",
      label: t`Delete project`,
      icon: Trash2Icon,
      destructive: true,
      disabledReason:
        project.tasks_total > 0 ? t`Only a project without tasks can be deleted.` : undefined,
      onSelect: () => confirm("delete"),
    });
  }

  const addTaskButton = canAddTask ? (
    <Button
      variant="outline"
      size="sm"
      onClick={() => newTask.open("task")}
      className="pointer-coarse:h-11"
    >
      <PlusIcon aria-hidden="true" data-icon="inline-start" />
      {t`Create task`}
    </Button>
  ) : null;
  const managePeopleButton = canEditPeople ? (
    <Button
      variant="outline"
      size="sm"
      onClick={() => people.open("edit")}
      className="pointer-coarse:h-11"
    >
      <UsersIcon aria-hidden="true" data-icon="inline-start" />
      {t`Manage members and reviewers`}
    </Button>
  ) : null;

  return (
    <DetailPage
      title={project.name}
      module={t`Projects`}
      recordId={project.id}
      // Same two meta lines as the skeleton: the owner name may arrive later (F-r8-010).
      metaLinesOnPhone={2}
      crumbs={[
        {
          label: t`Projects`,
          link: { to: "/projects", search: recallListSearch("/projects", {}) },
        },
      ]}
      // Risk sits next to the status (visible at 360 px, F-after-059), not in the folded facts.
      status={
        <>
          <ProjectStatusBadge status={project.status} />
          {active ? (
            <span className="inline-flex items-center gap-1">
              <RiskBadge risk={project.risk} />
              <RiskHelp kind="project" />
            </span>
          ) : null}
        </>
      }
      meta={
        <>
          <span className="max-w-[40ch] min-w-0">
            <DivisionName
              lookup={divisions.data}
              divisionId={project.division_id}
              isPending={divisions.isPending}
            />
          </span>
          <DetailOwner user={project.created_by_user} />
        </>
      }
      primaryAction={
        canEdit ? (
          // Own route (§8.2: five fields with a long description, F-r3-029).
          <Link
            to="/projects/$projectId/edit"
            params={{ projectId: project.id }}
            className={buttonVariants({ className: "pointer-coarse:h-11" })}
          >
            <PencilIcon aria-hidden="true" data-icon="inline-start" />
            {t`Edit project`}
          </Link>
        ) : null
      }
      overflowActions={more}
      banner={<ProjectBanner project={project} />}
      facts={[
        {
          label: t`Dates`,
          value: <DateRange start={project.start_date} finish={project.finish_date} />,
        },
        // No progress to draw without tasks: the Tasks fact says "No tasks" (W-11, F-r5-039).
        ...(project.tasks_total > 0
          ? [
              {
                label: t`Progress`,
                value: <ProgressBar value={project.progress} label={t`Project progress`} />,
              },
            ]
          : []),
        {
          label: t`Tasks`,
          value: <TaskCount labelled done={project.tasks_done} total={project.tasks_total} />,
        },
      ]}
      // Tasks open the main column, beside the aside (D-4, F-r4-012); then the description.
      main={<ProjectDescription project={project} />}
      activity={<RecordActivitySlot type="project" id={project.id} version={project.version} />}
      childList={
        <ProjectTasksSection
          projectId={project.id}
          search={search}
          addButton={addTaskButton}
          assignable={active}
          total={project.tasks_total}
        />
      }
      aside={
        <>
          <ProjectPeopleSection project={project} manageButton={managePeopleButton} />
          <KnowledgeLinksSection
            targetType="project"
            targetId={project.id}
            links={project.knowledge_links}
            canLink={project.permissions?.can_link_knowledge === true}
            divisionId={project.division_id}
            card
            headingId="project-knowledge-heading"
          />
          <ProjectDetailsCard project={project} />
        </>
      }
    >
      {peopleMounted ? (
        <Suspense fallback={null}>
          <ProjectPeopleSheet project={project} open={peopleOpen} onClose={people.close} />
        </Suspense>
      ) : null}
      {taskMounted ? (
        <Suspense fallback={null}>
          <CreateTaskDialog
            parent={{
              kind: "project",
              id: project.id,
              name: project.name,
              divisionId: project.division_id,
            }}
            open={taskOpen}
            onClose={newTask.close}
          />
        </Suspense>
      ) : null}
      {action ? (
        <Suspense fallback={null}>
          <ProjectStatusDialog
            key={action.seq}
            action={action.kind}
            project={project}
            open={actionOpen}
            onOpenChange={setActionOpen}
          />
        </Suspense>
      ) : null}
    </DetailPage>
  );
}

export function ProjectDetailPage() {
  const { t } = useLingui();
  const { projectId } = projectRoute.useParams();
  const search = projectRoute.useSearch();
  const query = useProject(projectId);
  // Header actions to reserve while loading (D-25, F-r6-007): a /me hint, display only.
  const perms = usePermissions();
  // The task list does not depend on the project response: request both at once (no waterfall).
  usePrefetchProjectTasks(projectId, search);
  // The old edit dialog (`?edit=project`) is now its own route.
  const legacyEdit = useLegacySearchParam("edit");

  if (legacyEdit === "project")
    return <Navigate to="/projects/$projectId/edit" params={{ projectId }} replace />;
  if (query.data) return <ProjectView project={query.data} />;
  // 404/403 also cover ids of other tenants or divisions the caller cannot read (G2, D-26).
  return (
    <DetailFallback
      actions={perms?.create_projects === true ? "row" : false}
      // Status, risk, division, owner and ID take two lines on phones.
      metaLinesOnPhone={2}
      query={query}
      validId={isRecordId(projectId)}
      objectName={t`Project`}
      errorTitle={t`Project couldn’t be loaded`}
      // Same slots as the loaded page: dates, progress, tasks (F-r4-031).
      facts={3}
      unavailable={{
        title: t`Project not available`,
        list: { label: t`Go to Projects`, link: { to: "/projects" } },
      }}
    />
  );
}
