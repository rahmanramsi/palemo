import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
import { useLocation } from "@tanstack/react-router";
import { cn } from "cn";
import { FileTextIcon, FolderIcon } from "lucide-react";
import { useState, type DragEvent } from "react";

import type { Pin } from "@/api/generated/model/pin";
import { dropLineClass } from "@/app/shell/drop-line";
import { GroupHeading } from "@/app/shell/group-heading";
import {
  rememberProjectClick,
  useActivePinId,
  usePublishOpenPin,
} from "@/app/shell/pins-section/active-pin";
import { openPinOf, orderByIds, planPinMove, visiblePins } from "@/app/shell/pins-section/model";
import { useOpenTaskId } from "@/app/shell/pins-section/open-task";
import { PinContextMenu } from "@/app/shell/pins-section/pin-menu";
import { usePinActions, usePins } from "@/app/shell/pins-section/queries";
import { openProjectIdOf } from "@/app/shell/projects-section/model";
import {
  setWorkSectionCollapsed,
  useWorkSectionCollapsed,
  type WorkSectionScope,
} from "@/app/shell/section-storage";
import { ShellLink } from "@/app/shell/shell-link";
import { Collapsible, CollapsibleContent } from "@/components/ui/collapsible";
import {
  SidebarGroup,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar";
import { TaskNumber } from "@/shared/display/task-number";
import { taskStatusIcons, taskStatusLabels } from "@/shared/display/task-status";

const PINS_LIST_ID = "work-pins-list";

function PinnedTask({ task, current }: { task: NonNullable<Pin["task"]>; current: boolean }) {
  const { i18n } = useLinguiRuntime();
  const Icon = taskStatusIcons[task.status];
  return (
    <SidebarMenuButton
      isActive={current}
      title={task.title}
      render={
        <ShellLink
          link={{ to: "/tasks/$taskId", params: { taskId: task.id } }}
          current={current ? "page" : null}
          draggable={false}
        />
      }
    >
      <Icon aria-hidden="true" />
      <span className="sr-only">{i18n._(taskStatusLabels[task.status])}, </span>
      <TaskNumber value={task.key} className="shrink-0 text-current opacity-70" />
      <span>{task.title}</span>
    </SidebarMenuButton>
  );
}

function PinnedProject({
  project,
  current,
}: {
  project: NonNullable<Pin["project"]>;
  current: boolean;
}) {
  return (
    <SidebarMenuButton
      isActive={current}
      title={project.name}
      render={
        <ShellLink
          link={{ to: "/projects/$projectId", params: { projectId: project.id } }}
          current={current ? "page" : null}
          draggable={false}
          onClick={(event) =>
            rememberProjectClick({ projectId: project.id.toLowerCase(), from: "pin" }, event)
          }
        />
      }
    >
      <FolderIcon aria-hidden="true" />
      <span>{project.name}</span>
    </SidebarMenuButton>
  );
}

function PinnedDocument({
  document,
  current,
}: {
  document: NonNullable<Pin["knowledge"]>;
  current: boolean;
}) {
  return (
    <SidebarMenuButton
      isActive={current}
      title={document.title}
      render={
        <ShellLink
          link={{ to: "/knowledge/$id", params: { id: document.id } }}
          current={current ? "page" : null}
          draggable={false}
        />
      }
    >
      <FileTextIcon aria-hidden="true" />
      <span dir="auto">{document.title}</span>
    </SidebarMenuButton>
  );
}

const sectionOfKind = { work: "pinned", documents: "documents" } as const;

export default function PinsGroup({
  scope,
  kind = "work",
}: {
  scope: WorkSectionScope;
  kind?: keyof typeof sectionOfKind;
}) {
  const { t } = useLingui();
  const title = t`Pinned`;
  const pins = usePins(scope.divisionId);
  const actions = usePinActions(scope.divisionId);
  const collapsed = useWorkSectionCollapsed(scope, sectionOfKind[kind]);
  const [expanded, setExpanded] = useState(false);
  const [drag, setDrag] = useState<{ id: string; over: number; order: string[] } | null>(null);
  const ofKind = (pins.data ?? []).filter(
    (pin) => (pin.item_type === "knowledge") === (kind === "documents"),
  );
  const all = orderByIds(ofKind, drag?.order ?? null);
  const { shown, hidden } = visiblePins(all, expanded);
  const openTaskId = useOpenTaskId(scope.divisionId);
  const openProjectId = useLocation({ select: (location) => openProjectIdOf(location.pathname) });
  const openDocumentId = useLocation({
    select: ({ pathname, search }) => {
      const doc = pathname === "/knowledge" ? (search as { doc?: unknown }).doc : null;
      return typeof doc === "string" ? doc.toLowerCase() : null;
    },
  });
  usePublishOpenPin(collapsed ? null : openPinOf(shown, openTaskId, openProjectId, openDocumentId));
  const activePinId = useActivePinId();

  if (all.length === 0) return null;

  const dropSlot = (event: DragEvent<HTMLLIElement>, index: number) => {
    const box = event.currentTarget.getBoundingClientRect();
    return event.clientY > box.top + box.height / 2 ? index + 1 : index;
  };

  return (
    <Collapsible
      open={!collapsed}
      onOpenChange={(open) => setWorkSectionCollapsed(scope, sectionOfKind[kind], !open)}
      render={<SidebarGroup role="group" aria-label={title} />}
    >
      <GroupHeading title={title} open={!collapsed} />
      <CollapsibleContent>
        <SidebarMenu id={PINS_LIST_ID}>
          {shown.map((pin, index) => {
            const active = pin.id === activePinId;
            const showDrop = drag !== null && drag.id !== pin.id && drag.over === index;
            return (
              <SidebarMenuItem
                key={pin.id}
                draggable
                onDragStart={(event) => {
                  event.dataTransfer.effectAllowed = "move";
                  setDrag({ id: pin.id, over: index, order: all.map((item) => item.id) });
                }}
                onDragOver={(event) => {
                  if (!drag) return;
                  event.preventDefault();
                  event.dataTransfer.dropEffect = "move";
                  const over = dropSlot(event, index);
                  if (over !== drag.over) setDrag({ ...drag, over });
                }}
                onDrop={(event) => {
                  if (!drag) return;
                  event.preventDefault();
                  const plan = planPinMove(all, drag.id, dropSlot(event, index));
                  setDrag(null);
                  if (plan) void actions.move(plan);
                }}
                onDragEnd={() => setDrag(null)}
                className={cn(drag?.id === pin.id && "opacity-50", showDrop && dropLineClass)}
              >
                {pin.task ? (
                  <PinContextMenu
                    itemType="task"
                    itemId={pin.task.id}
                    divisionId={scope.divisionId}
                  >
                    <PinnedTask task={pin.task} current={active} />
                  </PinContextMenu>
                ) : pin.project ? (
                  <PinContextMenu
                    itemType="project"
                    itemId={pin.project.id}
                    divisionId={scope.divisionId}
                  >
                    <PinnedProject project={pin.project} current={active} />
                  </PinContextMenu>
                ) : pin.knowledge ? (
                  <PinContextMenu
                    itemType="knowledge"
                    itemId={pin.knowledge.id}
                    divisionId={pin.knowledge.division_id}
                  >
                    <PinnedDocument document={pin.knowledge} current={active} />
                  </PinContextMenu>
                ) : null}
              </SidebarMenuItem>
            );
          })}
        </SidebarMenu>
        {hidden > 0 ? (
          <SidebarMenuButton
            aria-expanded={expanded}
            aria-controls={PINS_LIST_ID}
            onClick={() => setExpanded(!expanded)}
            className="text-muted-foreground"
          >
            <span>{expanded ? t`Show less` : t`Show ${hidden} more`}</span>
          </SidebarMenuButton>
        ) : null}
      </CollapsibleContent>
    </Collapsible>
  );
}
