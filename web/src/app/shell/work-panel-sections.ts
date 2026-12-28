import type { ComponentType } from "react";

import InboxPanelSection from "@/app/shell/inbox-section/inbox-panel-section";
import PinsPanelSection from "@/app/shell/pins-section/pins-panel-section";
import ProjectsPanelSection from "@/app/shell/projects-section/projects-panel-section";
import type { WorkSectionId, WorkSectionScope } from "@/app/shell/section-storage";
import TasksPanelSection from "@/features/tasks/work-views/panel-section";

export interface WorkPanelSlotProps {
  scope: WorkSectionScope;
  active: boolean;
}

export type WorkPanelSlot = ComponentType<WorkPanelSlotProps>;

export const workPanelSections: Record<WorkSectionId, WorkPanelSlot> = {
  pinned: PinsPanelSection,
  inbox: InboxPanelSection,
  tasks: TasksPanelSection,
  projects: ProjectsPanelSection,
};
