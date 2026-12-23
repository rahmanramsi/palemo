import { useLingui } from "@lingui/react/macro";
import { useLocation } from "@tanstack/react-router";
import { cn } from "cn";
import { FolderIcon } from "lucide-react";
import { useState, type DragEvent } from "react";

import {
  rememberProjectClick,
  useActivePinId,
  usePublishOpenPin,
} from "@/app/shell/pins-section/active-pin";
import { openPinOf, orderByIds, planPinMove, visiblePins } from "@/app/shell/pins-section/model";
import { useOpenTaskId } from "@/app/shell/pins-section/open-task";
import { PinContextMenu } from "@/app/shell/pins-section/pin-menu";
import { PinnedTaskLink } from "@/app/shell/pins-section/pinned-task-link";
import { usePinActions, usePins } from "@/app/shell/pins-section/queries";
import { ProjectPanelLink } from "@/app/shell/projects-section/project-link";
import { openProjectIdOf } from "@/app/shell/projects-section/model";
import { panelRowClass } from "@/app/shell/row-class";
import { useWorkSectionCollapsed } from "@/app/shell/section-storage";
import { WorkPanelSection } from "@/app/shell/work-panel";
import type { WorkPanelSlotProps } from "@/app/shell/work-panel-sections";

const PINS_LIST_ID = "work-pins-list";

export default function PinsPanelSection({ scope }: WorkPanelSlotProps) {
  const { t } = useLingui();
  const title = t`Pinned`;
  const pins = usePins(scope.divisionId);
  const actions = usePinActions(scope.divisionId);
  const collapsed = useWorkSectionCollapsed(scope, "pinned");
  const [expanded, setExpanded] = useState(false);
  const [drag, setDrag] = useState<{ id: string; over: number; order: string[] } | null>(null);
  const all = orderByIds(pins.data ?? [], drag?.order ?? null);
  const { shown, hidden } = visiblePins(all, expanded);
  const openTaskId = useOpenTaskId(scope.divisionId);
  const openProjectId = useLocation({ select: (location) => openProjectIdOf(location.pathname) });
  usePublishOpenPin(collapsed ? null : openPinOf(shown, openTaskId, openProjectId));
  const activePinId = useActivePinId();

  if (all.length === 0) return null;

  const dropSlot = (event: DragEvent<HTMLLIElement>, index: number) => {
    const box = event.currentTarget.getBoundingClientRect();
    return event.clientY > box.top + box.height / 2 ? index + 1 : index;
  };

  return (
    <WorkPanelSection id="pinned" scope={scope} title={title}>
      <ul id={PINS_LIST_ID} className="grid grid-cols-[minmax(0,1fr)] gap-0.5">
        {shown.map((pin, index) => {
          const active = pin.id === activePinId;
          const showDrop = drag !== null && drag.id !== pin.id && drag.over === index;
          return (
            <li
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
              className={cn(
                "relative flex min-w-0",
                drag?.id === pin.id && "opacity-50",
                showDrop &&
                  "before:absolute before:inset-x-1 before:-top-px before:h-0.5 before:rounded-full before:bg-sidebar-ring",
              )}
            >
              {pin.task ? (
                <PinContextMenu itemType="task" itemId={pin.task.id} divisionId={scope.divisionId}>
                  <PinnedTaskLink task={pin.task} current={active} />
                </PinContextMenu>
              ) : pin.project ? (
                <PinContextMenu
                  itemType="project"
                  itemId={pin.project.id}
                  divisionId={scope.divisionId}
                >
                  <ProjectPanelLink
                    projectId={pin.project.id}
                    current={active ? "page" : null}
                    draggable={false}
                    onClick={(event) => {
                      if (!pin.project) return;
                      rememberProjectClick(
                        { projectId: pin.project.id.toLowerCase(), from: "pin" },
                        event,
                      );
                    }}
                    className={panelRowClass}
                  >
                    <FolderIcon aria-hidden="true" className="size-4 shrink-0" />
                    <span className="min-w-0 flex-1 truncate">{pin.project.name}</span>
                  </ProjectPanelLink>
                </PinContextMenu>
              ) : null}
            </li>
          );
        })}
      </ul>
      {hidden > 0 ? (
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls={PINS_LIST_ID}
          onClick={() => setExpanded(!expanded)}
          className={cn(panelRowClass, "min-h-7 flex-none text-xs")}
        >
          {expanded ? t`Show less` : t`Show ${hidden} more`}
        </button>
      ) : null}
    </WorkPanelSection>
  );
}
