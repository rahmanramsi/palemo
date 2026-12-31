import { useLingui } from "@lingui/react/macro";
import { Link, Navigate } from "@tanstack/react-router";
import { PencilIcon, PlusIcon } from "lucide-react";
import { Suspense, useRef, useState } from "react";

import type { ProjectDetail } from "@/api/generated/model/projectDetail";
import { Button, buttonVariants } from "@/components/ui/button";
import { RecordActivityButton, RecordActivitySheet } from "@/features/audit/record-activity-sheet";
import { useProjectAccess } from "@/features/projects/access";
import {
  ProjectBanner,
  ProjectDescription,
  ProjectFullName,
} from "@/features/projects/components/project-overview";
import {
  ProjectPanel,
  ProjectPeopleAndInfo,
  ProjectProperties,
} from "@/features/projects/components/project-properties";
import { ProjectSkeleton } from "@/features/projects/components/project-skeleton";
import type { ProjectStatusAction } from "@/features/projects/components/project-status-dialog";
import { ProjectTasksSection } from "@/features/projects/components/project-tasks-section";
import { useProjectMenu } from "@/features/projects/components/use-project-menu";
import { projectRoute, useProject } from "@/features/projects/queries";
import { BarActionLabel, barActionSizeClass } from "@/shared/components/bar-action";
import { PageFrame } from "@/shared/components/page-frame";
import { DetailOverflowMenu } from "@/shared/detail/detail-actions";
import { isRecordId } from "@/shared/detail/detail-nav";
import { DETAIL_PANEL_ID, DETAIL_PANEL_STORAGE_KEY } from "@/shared/detail/detail-page";
import { DetailFallback } from "@/shared/detail/detail-states";
import { useOriginCrumbs } from "@/shared/detail/origin-crumbs";
import { useSidePanel } from "@/shared/detail/side-panel-state";
import { lazyWithRetry } from "@/shared/lib/lazy";
import { useLegacySearchParam } from "@/shared/lib/legacy-search";
import { recallListSearch } from "@/shared/lib/list-memory";
import { usePermissions } from "@/shared/lib/permissions";
import { useIsMobile } from "@/shared/overlays/use-media-query";
import { useMountAfterFirstOpen, useOverlayParam } from "@/shared/overlays/use-overlay-param";

const ProjectPeopleSheet = lazyWithRetry(
  () => import("@/features/projects/components/project-people-sheet"),
);
const CreateTaskDialog = lazyWithRetry(() => import("@/shared/tasks/create-task-dialog"));
const ProjectStatusDialog = lazyWithRetry(
  () => import("@/features/projects/components/project-status-dialog"),
);

function useStatusDialog(project: ProjectDetail) {
  const [action, setAction] = useState<{ kind: ProjectStatusAction; seq: number } | null>(null);
  const [open, setOpen] = useState(false);
  const ask = (kind: ProjectStatusAction) => {
    setAction((prev) => ({ kind, seq: (prev?.seq ?? 0) + 1 }));
    setOpen(true);
  };
  const dialog = action ? (
    <Suspense fallback={null}>
      <ProjectStatusDialog
        key={action.seq}
        action={action.kind}
        project={project}
        open={open}
        onOpenChange={setOpen}
      />
    </Suspense>
  ) : null;
  return { ask, dialog };
}

function ProjectView({ project }: { project: ProjectDetail }) {
  const { t } = useLingui();
  const phone = useIsMobile();
  const search = projectRoute.useSearch();
  const access = useProjectAccess();
  const active = project.status === "active";
  const canEdit = active && access.canManage(project);
  const canEditPeople = active && access.canManagePeople(project);
  const canAddTask = active && access.canCreateTasks(project);

  const people = useOverlayParam("people");
  const peopleOpen = canEditPeople && people.value === "edit";
  const peopleMounted = useMountAfterFirstOpen(peopleOpen);
  const newTask = useOverlayParam("new");
  const taskOpen = canAddTask && newTask.value === "task";
  const taskMounted = useMountAfterFirstOpen(taskOpen);

  const status = useStatusDialog(project);
  const menuRef = useRef<HTMLButtonElement>(null);
  const menu = useProjectMenu({ project, withBarActions: phone, onStatusAction: status.ask });
  const activityRecord = {
    type: "project",
    id: project.id,
    version: project.version,
    recordName: project.name,
  } as const;

  const crumbs = useOriginCrumbs([
    {
      label: t`Projects`,
      link: { to: "/projects", search: recallListSearch("/projects", {}) },
    },
  ]);
  const [frameRef, panel] = useSidePanel(DETAIL_PANEL_STORAGE_KEY);
  const sides = {
    project,
    onManagePeople: canEditPeople ? () => people.open("edit") : undefined,
  };

  return (
    <PageFrame
      title={project.name}
      documentTitle={`${project.name} – ${t`Projects`}`}
      crumbs={crumbs}
      frameRef={frameRef}
      panel={{
        id: DETAIL_PANEL_ID,
        label: t`Properties`,
        state: panel,
        content: <ProjectPanel {...sides} />,
      }}
      actions={
        <>
          {phone ? null : <RecordActivityButton {...activityRecord} />}
          {canEdit && !phone ? (
            <Link
              to="/projects/$projectId/edit"
              params={{ projectId: project.id }}
              className={buttonVariants({ variant: "outline", className: barActionSizeClass })}
            >
              <BarActionLabel icon={PencilIcon} label={t`Edit project`} />
            </Link>
          ) : null}
          <DetailOverflowMenu actions={menu} variant="ghost" triggerRef={menuRef} />
          {canAddTask ? (
            <Button className={barActionSizeClass} onClick={() => newTask.open("task")}>
              <BarActionLabel icon={PlusIcon} label={t`Create task`} />
            </Button>
          ) : null}
        </>
      }
      after={
        <>
          {phone ? <RecordActivitySheet {...activityRecord} finalFocus={menuRef} /> : null}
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
          {status.dialog}
        </>
      }
    >
      <ProjectFullName name={project.name} />
      <ProjectBanner project={project} />
      {panel.fits ? null : (
        <div className="rounded-xl border bg-card p-4">
          <ProjectProperties project={project} />
        </div>
      )}
      <ProjectDescription project={project} />
      <ProjectTasksSection
        projectId={project.id}
        divisionId={project.division_id}
        search={search}
        assignable={active}
        total={project.tasks_total}
        people={project.people.map((person) => person.user)}
      />
      {panel.fits ? null : <ProjectPeopleAndInfo {...sides} />}
    </PageFrame>
  );
}

export function ProjectDetailPage() {
  const { t } = useLingui();
  const { projectId } = projectRoute.useParams();
  const query = useProject(projectId);
  const permissions = usePermissions();
  const legacyEdit = useLegacySearchParam("edit");

  if (legacyEdit === "project")
    return <Navigate to="/projects/$projectId/edit" params={{ projectId }} replace />;
  if (query.data) return <ProjectView project={query.data} />;
  if (isRecordId(projectId) && !query.error)
    return <ProjectSkeleton withActions={permissions?.create_projects === true} />;
  return (
    <DetailFallback
      query={query}
      validId={isRecordId(projectId)}
      objectName={t`Project`}
      errorTitle={t`Project couldn’t be loaded`}
      unavailable={{
        title: t`Project not available`,
        list: { label: t`Go to Projects`, link: { to: "/projects" } },
      }}
    />
  );
}
