import { useLingui } from "@lingui/react/macro";
import { useLocation } from "@tanstack/react-router";
import { EyeIcon, LayersIcon, UserCheckIcon, type LucideIcon } from "lucide-react";

import { useActivePinId } from "@/app/shell/pins-section/active-pin";
import { panelRowClass } from "@/app/shell/row-class";
import { WorkPanelSection } from "@/app/shell/work-panel";
import type { WorkPanelSlotProps } from "@/app/shell/work-panel-sections";
import { useWorkViewLabels } from "@/features/tasks/work-views/labels";
import { workViewIds, workViewOf, type WorkViewId } from "@/features/tasks/work-views/model";
import { WorkViewLink } from "@/features/tasks/work-views/view-link";

const icons: Record<WorkViewId, LucideIcon> = {
  all: LayersIcon,
  assigned: UserCheckIcon,
  followed: EyeIcon,
};

export default function TasksPanelSection({ scope, active }: WorkPanelSlotProps) {
  const { t } = useLingui();
  const labels = useWorkViewLabels();
  const pinIsActive = useActivePinId() !== null;
  const currentView = useLocation({
    select: (location) => workViewOf((location.search as Record<string, unknown>)["view"]),
  });
  return (
    <WorkPanelSection id="tasks" scope={scope} title={t`Tasks`}>
      <ul className="grid grid-cols-[minmax(0,1fr)] gap-0.5">
        {workViewIds.map((view) => {
          const Icon = icons[view];
          const current = active && view === currentView && !pinIsActive;
          return (
            <li key={view} className="flex min-w-0">
              <WorkViewLink view={view} current={current ? "page" : null} className={panelRowClass}>
                <Icon aria-hidden="true" className="size-4 shrink-0" />
                <span className="min-w-0 flex-1 truncate">{labels[view]}</span>
              </WorkViewLink>
            </li>
          );
        })}
      </ul>
    </WorkPanelSection>
  );
}
