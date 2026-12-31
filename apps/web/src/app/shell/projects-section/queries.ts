import { useListProjects } from "@/api/generated/endpoints/projects/projects";
import type { ProjectCompactList } from "@/api/generated/model/projectCompactList";
import type { ProjectList } from "@/api/generated/model/projectList";
import { projectPanelParams } from "@/app/shell/projects-section/model";

const PROJECTS_STALE_MS = 60_000;

function compactProjects(data: ProjectList | ProjectCompactList): ProjectCompactList {
  if (data.fields !== "compact") throw new Error("Unexpected full project list");
  return data;
}

export function usePanelProjects(divisionId: string | null, enabled: boolean) {
  return useListProjects(projectPanelParams(divisionId ?? ""), {
    query: {
      enabled: enabled && divisionId !== null,
      staleTime: PROJECTS_STALE_MS,
      select: compactProjects,
    },
  });
}
