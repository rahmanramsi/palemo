import type { WorkSectionId, WorkSectionScope } from "@/app/shell/section-storage";
import { useShellState } from "@/app/shell/shell-state";
import { useWorkPanelReady } from "@/app/shell/work-panel-ready";
import { workPanelSections } from "@/app/shell/work-panel-sections";
import { cn } from "@/shared/lib/utils";

const sectionOrder: readonly WorkSectionId[] = ["pinned", "inbox", "tasks", "projects"];

export default function WorkPanelBody({ scope }: { scope: WorkSectionScope }) {
  const { active } = useShellState();
  const shown = useWorkPanelReady(scope);
  return (
    <div
      aria-busy={!shown || undefined}
      className={cn("grid grid-cols-[minmax(0,1fr)] gap-3", !shown && "invisible")}
    >
      {sectionOrder.map((id) => {
        const Slot = workPanelSections[id];
        return <Slot key={id} scope={scope} active={active.workPanel === id} />;
      })}
    </div>
  );
}
