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
import { RecordActivityButton } from "@/features/audit/record-activity-sheet";
import { KnowledgeLinksSection } from "@/features/knowledge";
import { useProjectAccess } from "@/features/projects/access";
import {
  DateRange,
  DivisionName,
  ProjectStatusBadge,
  TaskCount,
} from "@/features/projects/components/project-cells";
import { ProjectPeopleSection } from "@/features/projects/components/project-info-section";
import {
  ProjectBanner,
  ProjectCompletedOn,
  ProjectDescription,
} from "@/features/projects/components/project-overview";
import type { ProjectStatusAction } from "@/features/projects/components/project-status-dialog";
import { ProjectTasksSection } from "@/features/projects/components/project-tasks-section";
import { projectRoute, usePrefetchProjectTasks, useProject } from "@/features/projects/queries";
import type { DetailAction } from "@/shared/detail/detail-actions";
import { isRecordId } from "@/shared/detail/detail-nav";
import { DetailPage } from "@/shared/detail/detail-page";
import { DetailFallback } from "@/shared/detail/detail-states";
import { usePermissions } from "@/shared/lib/permissions";
import { ProgressBar } from "@/shared/display/progress-bar";
import { RiskHelp } from "@/shared/display/risk-help";
import { RiskBadge } from "@/shared/display/status-badge";
import { completionPercent, useFormat } from "@/shared/lib/format";
import { useRecordDivisionLookup } from "@/shared/lookups/divisions";
import { useMountAfterFirstOpen, useOverlayParam } from "@/shared/overlays/use-overlay-param";
import { useLegacySearchParam } from "@/shared/lib/legacy-search";
import { recallListSearch } from "@/shared/lib/list-memory";
import { PicAvatars } from "@/shared/display/pic-avatars";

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
  const divisions = useRecordDivisionLookup(project.division_id);
  const active = project.status === "active";
  const canManage = access.canManage(project);
  const canEdit = canManage && active;
  const canEditPeople = access.canManagePeople(project) && active;
  const canAddTask = active && access.canCreateTasks(project);
  const canDelete = access.canDelete(project);
  const canComplete = active && access.canComplete(project);
  const canReopen = project.status === "completed" && access.canReopen(project);
  const canLinkKnowledge = project.permissions?.can_link_knowledge === true;

  const people = useOverlayParam("people");
  const peopleOpen = canEditPeople && people.value === "edit";
  const peopleMounted = useMountAfterFirstOpen(peopleOpen);
  const newTask = useOverlayParam("new");
  const taskOpen = canAddTask && newTask.value === "task";
  const taskMounted = useMountAfterFirstOpen(taskOpen);

  const [action, setAction] = useState<{ kind: ProjectStatusAction; seq: number } | null>(null);
  const [actionOpen, setActionOpen] = useState(false);
  const confirm = (kind: ProjectStatusAction) => {
    setAction((prev) => ({ kind, seq: (prev?.seq ?? 0) + 1 }));
    setActionOpen(true);
  };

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
      aria-label={t`Manage members and reviewers`}
    >
      <UsersIcon aria-hidden="true" data-icon="inline-start" />
      {t`Manage`}
    </Button>
  ) : null;

  const board = search.view === "board";
  const tasksSection = (
    <ProjectTasksSection
      projectId={project.id}
      divisionId={project.division_id}
      search={search}
      addButton={addTaskButton}
      assignable={active}
      total={project.tasks_total}
      people={project.people.map((person) => person.user)}
    />
  );

  return (
    <DetailPage
      title={project.name}
      module={t`Projects`}
      metaLinesOnPhone={2}
      crumbs={[
        {
          label: t`Projects`,
          link: { to: "/projects", search: recallListSearch("/projects", {}) },
        },
      ]}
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
        project.pics.length > 0 ? (
          <span className="inline-flex min-w-0 items-center gap-1.5" data-project-pics="">
            {t`PIC`}
            <PicAvatars people={project.pics} withName className="text-foreground" />
          </span>
        ) : null
      }
      primaryAction={
        canEdit ? (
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
        {
          label: t`Progress`,
          value:
            project.tasks_total > 0 ? (
              <span className="grid max-w-64 gap-1">
                <ProgressBar
                  value={completionPercent(project.tasks_done, project.tasks_total)}
                  label={t`Project progress`}
                />
                <span className="text-xs text-muted-foreground">
                  <TaskCount labelled done={project.tasks_done} total={project.tasks_total} />
                </span>
              </span>
            ) : (
              <TaskCount labelled done={project.tasks_done} total={project.tasks_total} />
            ),
        },
        {
          label: t`Task review`,
          value: project.review_required ? t`Required` : t`Not required`,
        },
        project.status === "completed" && {
          label: t`Completed`,
          value: <ProjectCompletedOn project={project} />,
        },
      ]}
      main={<ProjectDescription project={project} />}
      activity={
        <RecordActivityButton
          type="project"
          id={project.id}
          version={project.version}
          recordName={project.name}
        />
      }
      sectionNav={board ? tasksSection : undefined}
      childList={board ? undefined : tasksSection}
      aside={
        <>
          <ProjectPeopleSection project={project} manageButton={managePeopleButton} />
          {project.knowledge_links.length > 0 || canLinkKnowledge ? (
            <KnowledgeLinksSection
              targetType="project"
              targetId={project.id}
              links={project.knowledge_links}
              canLink={canLinkKnowledge}
              divisionId={project.division_id}
              card={project.knowledge_links.length > 0}
              headingId="project-knowledge-heading"
            />
          ) : null}
        </>
      }
      info={{
        recordId: project.id,
        createdBy: project.created_by_user,
        createdAt: project.created_at,
        updatedAt: project.updated_at,
        facts: [
          {
            label: t`Division`,
            value: (
              <DivisionName
                lookup={divisions.data}
                divisionId={project.division_id}
                isPending={divisions.isPending}
              />
            ),
          },
          project.project_type ? { label: t`Project type`, value: project.project_type } : null,
        ],
      }}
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
              reviewRequired: project.review_required,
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
  const perms = usePermissions();
  usePrefetchProjectTasks(projectId, search);
  const legacyEdit = useLegacySearchParam("edit");

  if (legacyEdit === "project")
    return <Navigate to="/projects/$projectId/edit" params={{ projectId }} replace />;
  if (query.data) return <ProjectView project={query.data} />;
  return (
    <DetailFallback
      actions={perms?.create_projects === true ? "row" : false}
      metaLinesOnPhone={2}
      query={query}
      validId={isRecordId(projectId)}
      objectName={t`Project`}
      errorTitle={t`Project couldn’t be loaded`}
      facts={3}
      unavailable={{
        title: t`Project not available`,
        list: { label: t`Go to Projects`, link: { to: "/projects" } },
      }}
    />
  );
}
