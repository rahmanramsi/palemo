import { useState } from "react";

import { usePins } from "@/app/shell/pins-section/queries";
import { usePanelProjects } from "@/app/shell/projects-section/queries";
import { useWorkSectionCollapsed, type WorkSectionScope } from "@/app/shell/section-storage";
import type { AppSpace } from "@/app/shell/shell-model";
import { useRecentKnowledge } from "@/features/knowledge/queries";

export interface FirstLoad {
  status: "pending" | "error" | "success";
  fetchStatus: "fetching" | "paused" | "idle";
  failureCount: number;
}

export function firstLoadSettled(load: FirstLoad): boolean {
  return load.status !== "pending" || load.failureCount > 0 || load.fetchStatus === "paused";
}

export function useSpaceGroupsReady(scope: WorkSectionScope | null, space: AppSpace): boolean {
  const divisionId = scope?.divisionId ?? null;
  const projectsShown = !useWorkSectionCollapsed(scope, "projects") && space === "work";
  const pins = usePins(divisionId);
  const projects = usePanelProjects(divisionId, projectsShown);
  const documents = space === "knowledge";
  const recents = useRecentKnowledge(documents);
  const settled =
    divisionId !== null &&
    firstLoadSettled(pins) &&
    (!projectsShown || firstLoadSettled(projects)) &&
    (!documents || firstLoadSettled(recents));
  const [readyFor, setReadyFor] = useState(settled ? divisionId : null);
  if (settled && readyFor !== divisionId) setReadyFor(divisionId);
  return settled || (divisionId !== null && readyFor === divisionId);
}
