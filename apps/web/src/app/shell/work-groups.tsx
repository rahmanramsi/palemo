import PinsGroup from "@/app/shell/pins-section/pins-group";
import ProjectsGroup from "@/app/shell/projects-section/projects-group";
import type { WorkSectionScope } from "@/app/shell/section-storage";
import type { AppSpace } from "@/app/shell/shell-model";
import { useSpaceGroupsReady } from "@/app/shell/work-groups-ready";
import { RecentKnowledgeGroup } from "@/features/knowledge/components/recent-knowledge-group";
import { cn } from "@/shared/lib/utils";

export default function SpaceGroups({
  scope,
  space,
}: {
  scope: WorkSectionScope;
  space: AppSpace;
}) {
  const shown = useSpaceGroupsReady(scope, space);
  return (
    <div aria-busy={!shown || undefined} className={cn(!shown && "invisible")}>
      {space === "knowledge" ? (
        <>
          <RecentKnowledgeGroup scope={scope} />
          <PinsGroup scope={scope} kind="documents" />
        </>
      ) : (
        <>
          <PinsGroup scope={scope} />
          <ProjectsGroup scope={scope} />
        </>
      )}
    </div>
  );
}
