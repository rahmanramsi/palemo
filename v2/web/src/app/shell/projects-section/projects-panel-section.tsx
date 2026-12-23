import { useLingui } from "@lingui/react/macro";
import { useLocation } from "@tanstack/react-router";
import { cn } from "cn";
import { FolderIcon, PlusIcon } from "lucide-react";
import { useState, type DragEvent } from "react";

import { useGetProject, useListProjects } from "@/api/generated/endpoints/projects/projects";
import type { ProjectCompact } from "@/api/generated/model/projectCompact";
import type { ProjectCompactList } from "@/api/generated/model/projectCompactList";
import type { ProjectList } from "@/api/generated/model/projectList";
import { useSession } from "@/app/session";
import { rememberProjectClick, useActivePinId } from "@/app/shell/pins-section/active-pin";
import { PinContextMenu } from "@/app/shell/pins-section/pin-menu";
import {
  moveProject,
  openProjectIdOf,
  orderedProjects,
  projectPanelParams,
  withOpenProject,
} from "@/app/shell/projects-section/model";
import { ProjectPanelLink } from "@/app/shell/projects-section/project-link";
import { setProjectOrder, useProjectOrder } from "@/app/shell/projects-section/storage";
import { panelIconButtonClass, panelRowClass } from "@/app/shell/row-class";
import { useWorkSectionCollapsed } from "@/app/shell/section-storage";
import { WorkSectionTitleLink } from "@/app/shell/section-title";
import { ShellLink } from "@/app/shell/shell-link";
import { WorkPanelSection } from "@/app/shell/work-panel";
import type { WorkPanelSlotProps } from "@/app/shell/work-panel-sections";

const PROJECTS_PANEL_STALE_MS = 60_000;

function compactProjects(data: ProjectList | ProjectCompactList): ProjectCompactList {
  if (data.fields !== "compact") throw new Error("Unexpected full project list");
  return data;
}

type PanelProject = Pick<ProjectCompact, "id" | "name">;

export default function ProjectsPanelSection({ scope, active }: WorkPanelSlotProps) {
  const { t } = useLingui();
  const { me } = useSession();
  const title = t`Projects`;
  const collapsed = useWorkSectionCollapsed(scope, "projects");
  const order = useProjectOrder(scope);
  const query = useListProjects(projectPanelParams(scope.divisionId), {
    query: {
      enabled: !collapsed,
      staleTime: PROJECTS_PANEL_STALE_MS,
      select: compactProjects,
    },
  });
  const openId = useLocation({ select: (location) => openProjectIdOf(location.pathname) });
  const listed = query.data?.items ?? [];
  const inList = openId !== null && listed.some((project) => project.id.toLowerCase() === openId);
  const openQuery = useGetProject(openId ?? "", {
    query: { enabled: active && !collapsed && openId !== null && !inList },
  });
  const openDetail = openQuery.data;
  const openProject: PanelProject | null =
    openId !== null && !inList && openDetail && openDetail.division_id === scope.divisionId
      ? { id: openDetail.id, name: openDetail.name }
      : null;
  const rows = withOpenProject<PanelProject>(orderedProjects(listed, order), openProject);
  const pinIsActive = useActivePinId() !== null;
  const currentId =
    active && !collapsed ? (rows.find((row) => row.id.toLowerCase() === openId)?.id ?? null) : null;
  const more = Boolean(query.data?.next_cursor) && !openQuery.isLoading;
  const [drag, setDrag] = useState<{ id: string; over: number } | null>(null);
  const ids = rows.map((row) => row.id);

  const dropIndex = (event: DragEvent<HTMLLIElement>, index: number) => {
    const box = event.currentTarget.getBoundingClientRect();
    return event.clientY > box.top + box.height / 2 ? index + 1 : index;
  };

  return (
    <WorkPanelSection
      id="projects"
      scope={scope}
      title={title}
      titleSlot={
        <WorkSectionTitleLink
          id="projects"
          scope={scope}
          to="/projects"
          title={title}
          current={active && currentId === null && !pinIsActive ? "page" : null}
          collapsed={collapsed}
        />
      }
      actions={
        me?.permissions.create_projects ? (
          <ShellLink
            to="/projects/new"
            current={null}
            aria-label={t`Create project`}
            className={panelIconButtonClass}
          >
            <PlusIcon aria-hidden="true" className="size-3.5" />
          </ShellLink>
        ) : null
      }
    >
      <ul className="grid grid-cols-[minmax(0,1fr)] gap-0.5">
        {rows.map((project, index) => {
          const showDrop = drag !== null && drag.id !== project.id && drag.over === index;
          return (
            <li
              key={project.id}
              draggable
              onDragStart={(event) => {
                event.dataTransfer.effectAllowed = "move";
                setDrag({ id: project.id, over: index });
              }}
              onDragOver={(event) => {
                if (!drag) return;
                event.preventDefault();
                event.dataTransfer.dropEffect = "move";
                const over = dropIndex(event, index);
                if (over !== drag.over) setDrag({ ...drag, over });
              }}
              onDrop={(event) => {
                if (!drag) return;
                event.preventDefault();
                const from = ids.indexOf(drag.id);
                const to = dropIndex(event, index);
                setProjectOrder(scope, moveProject(ids, order, drag.id, to > from ? to - 1 : to));
                setDrag(null);
              }}
              onDragEnd={() => setDrag(null)}
              className={cn(
                "relative flex min-w-0",
                drag?.id === project.id && "opacity-50",
                showDrop &&
                  "before:absolute before:inset-x-1 before:-top-px before:h-0.5 before:rounded-full before:bg-sidebar-ring",
              )}
            >
              <PinContextMenu itemType="project" itemId={project.id} divisionId={scope.divisionId}>
                <ProjectPanelLink
                  projectId={project.id}
                  current={project.id === currentId && !pinIsActive ? "page" : null}
                  draggable={false}
                  onClick={(event) =>
                    rememberProjectClick(
                      { projectId: project.id.toLowerCase(), from: "project-row" },
                      event,
                    )
                  }
                  className={panelRowClass}
                >
                  <FolderIcon aria-hidden="true" className="size-4 shrink-0" />
                  <span className="min-w-0 flex-1 truncate">{project.name}</span>
                </ProjectPanelLink>
              </PinContextMenu>
            </li>
          );
        })}
      </ul>
      {more ? (
        <ShellLink
          to="/projects"
          current={null}
          className={cn(panelRowClass, "min-h-7 flex-none text-xs")}
        >
          {t`View all`}
        </ShellLink>
      ) : null}
    </WorkPanelSection>
  );
}
