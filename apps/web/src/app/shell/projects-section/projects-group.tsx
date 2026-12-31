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
import { dropLineClass } from "@/app/shell/drop-line";
import { GroupHeading, groupActionClass } from "@/app/shell/group-heading";
import { rememberProjectClick, useActivePinId } from "@/app/shell/pins-section/active-pin";
import { PinContextMenu } from "@/app/shell/pins-section/pin-menu";
import {
  moveProject,
  openProjectIdOf,
  orderedProjects,
  progressOf,
  projectPanelParams,
  withOpenProject,
} from "@/app/shell/projects-section/model";
import { setProjectOrder, useProjectOrder } from "@/app/shell/projects-section/storage";
import { ProgressRing } from "@/app/shell/projects-section/progress-ring";
import {
  setWorkSectionCollapsed,
  useWorkSectionCollapsed,
  type WorkSectionScope,
} from "@/app/shell/section-storage";
import { ShellLink } from "@/app/shell/shell-link";
import { useShellState } from "@/app/shell/shell-state";
import { Collapsible, CollapsibleContent } from "@/components/ui/collapsible";
import {
  SidebarGroup,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar";
import { useFormat } from "@/shared/lib/format";

const PROJECTS_STALE_MS = 60_000;

function compactProjects(data: ProjectList | ProjectCompactList): ProjectCompactList {
  if (data.fields !== "compact") throw new Error("Unexpected full project list");
  return data;
}

type SidebarProject = Pick<ProjectCompact, "id" | "name" | "tasks_done" | "tasks_total">;

export default function ProjectsGroup({ scope }: { scope: WorkSectionScope }) {
  const { t } = useLingui();
  const format = useFormat();
  const active = useShellState().active.work === "projects";
  const { me } = useSession();
  const title = t`Projects`;
  const collapsed = useWorkSectionCollapsed(scope, "projects");
  const order = useProjectOrder(scope);
  const query = useListProjects(projectPanelParams(scope.divisionId), {
    query: {
      enabled: !collapsed,
      staleTime: PROJECTS_STALE_MS,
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
  const openProject: SidebarProject | null =
    openId !== null && !inList && openDetail && openDetail.division_id === scope.divisionId
      ? openDetail
      : null;
  const rows = withOpenProject<SidebarProject>(orderedProjects(listed, order), openProject);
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
    <>
      <SidebarGroup className="hidden group-data-[collapsible=icon]:flex">
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              isActive={active}
              tooltip={title}
              aria-label={title}
              render={<ShellLink link={{ to: "/projects" }} current={active ? "page" : null} />}
            >
              <FolderIcon aria-hidden="true" />
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarGroup>
      <Collapsible
        open={!collapsed}
        onOpenChange={(open) => setWorkSectionCollapsed(scope, "projects", !open)}
        render={
          <SidebarGroup
            role="group"
            aria-label={title}
            className="group-data-[collapsible=icon]:hidden"
          />
        }
      >
        <GroupHeading
          title={title}
          link={{ to: "/projects" }}
          current={active && currentId === null && !pinIsActive}
          open={!collapsed}
        >
          {me?.permissions.create_projects ? (
            <ShellLink
              link={{ to: "/projects/new" }}
              aria-label={t`Create project`}
              title={t`Create project`}
              className={groupActionClass}
            >
              <PlusIcon aria-hidden="true" />
            </ShellLink>
          ) : null}
        </GroupHeading>
        <CollapsibleContent>
          <SidebarMenu>
            {rows.map((project, index) => {
              const showDrop = drag !== null && drag.id !== project.id && drag.over === index;
              const current = project.id === currentId && !pinIsActive;
              const percent = progressOf(project);
              const progress = format.percent(percent);
              return (
                <SidebarMenuItem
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
                    setProjectOrder(
                      scope,
                      moveProject(ids, order, drag.id, to > from ? to - 1 : to),
                    );
                    setDrag(null);
                  }}
                  onDragEnd={() => setDrag(null)}
                  className={cn(drag?.id === project.id && "opacity-50", showDrop && dropLineClass)}
                >
                  <PinContextMenu
                    itemType="project"
                    itemId={project.id}
                    divisionId={scope.divisionId}
                  >
                    <SidebarMenuButton
                      isActive={current}
                      title={project.name}
                      render={
                        <ShellLink
                          link={{ to: "/projects/$projectId", params: { projectId: project.id } }}
                          current={current ? "page" : null}
                          draggable={false}
                          onClick={(event) =>
                            rememberProjectClick(
                              { projectId: project.id.toLowerCase(), from: "project-row" },
                              event,
                            )
                          }
                        />
                      }
                    >
                      <ProgressRing percent={percent} label={t`Progress ${progress}`} />
                      <span>{project.name}</span>
                    </SidebarMenuButton>
                  </PinContextMenu>
                </SidebarMenuItem>
              );
            })}
            {more ? (
              <SidebarMenuItem>
                <SidebarMenuButton
                  className="text-muted-foreground"
                  render={<ShellLink link={{ to: "/projects" }} />}
                >
                  <span>{t`View all`}</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
            ) : null}
          </SidebarMenu>
        </CollapsibleContent>
      </Collapsible>
    </>
  );
}
