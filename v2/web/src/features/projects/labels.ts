// Translated labels for project enums used by the projects screens. Task status and priority
// labels are shared: src/shared/display/task-status.tsx and task-priority.ts.
import { msg } from "@lingui/core/macro";
import type { MessageDescriptor } from "@lingui/core";
import { BanIcon, CheckCheckIcon, CircleDotIcon, type LucideIcon } from "lucide-react";

import type { ProjectStatus } from "@/api/generated/model/projectStatus";
import type { StatusTone } from "@/shared/display/status-badge";

export const projectStatusOptions = [
  "active",
  "completed",
  "cancelled",
] as const satisfies readonly ProjectStatus[];

export const projectStatusLabels: Record<ProjectStatus, MessageDescriptor> = {
  active: msg`Active`,
  completed: msg`Completed`,
  cancelled: msg`Cancelled`,
};

export const projectStatusTone: Record<ProjectStatus, { tone: StatusTone; icon: LucideIcon }> = {
  active: { tone: "info", icon: CircleDotIcon },
  completed: { tone: "on_track", icon: CheckCheckIcon },
  cancelled: { tone: "neutral", icon: BanIcon },
};

export const riskOptions = ["on_track", "at_risk", "late"] as const;
