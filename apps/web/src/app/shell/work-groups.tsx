import PinsGroup from "@/app/shell/pins-section/pins-group";
import ProjectsGroup from "@/app/shell/projects-section/projects-group";
import type { WorkSectionScope } from "@/app/shell/section-storage";
import { useWorkGroupsReady } from "@/app/shell/work-groups-ready";
import { cn } from "@/shared/lib/utils";

export default function WorkGroups({ scope }: { scope: WorkSectionScope }) {
  const shown = useWorkGroupsReady(scope.divisionId);
  return (
    <div aria-busy={!shown || undefined} className={cn(!shown && "invisible")}>
      <PinsGroup scope={scope} />
      <ProjectsGroup scope={scope} />
    </div>
  );
}
