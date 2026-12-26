import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";

import { localeNames } from "@/app/i18n";
import { themeLabels } from "@/app/shell/preference-labels";
import { entityTypeLabels } from "@/features/audit/labels";
import {
  actualSourceLabels,
  aggregationLabels,
  directionLabels,
  frequencyLabels,
} from "@/features/objectives/labels";
import { projectStatusLabels } from "@/features/projects/labels";
import { decisionLabels, reviewLabels, scopeLabels } from "@/features/reviews/labels";
import { statusLabels as userStatusLabels } from "@/features/users/labels";
import { riskLabels } from "@/shared/display/status-badge";
import { taskPriorityLabels } from "@/shared/display/task-priority";
import { taskStatusLabels } from "@/shared/display/task-status";

const localeLabels: Record<string, MessageDescriptor> = Object.fromEntries(
  Object.entries(localeNames).map(([code, name]) => [code, { id: name, message: name }]),
);

const actualSourceLabelsWithRemoved: Record<string, MessageDescriptor> = {
  ...actualSourceLabels,
  manual: msg`Manual`,
};

export function enumLabels(
  entityType: string,
  key: string,
): Record<string, MessageDescriptor> | undefined {
  if (key === "risk") return riskLabels;
  if (key === "priority") return taskPriorityLabels;
  if (key === "theme") return themeLabels;
  if (key === "locale") return localeLabels;
  if (key === "reviewer_pool") return scopeLabels;
  if (key === "direction") return directionLabels;
  if (key === "decision") return decisionLabels;
  if (key === "frequency") return frequencyLabels;
  if (key === "aggregation") return aggregationLabels;
  if (key === "target_type") return entityTypeLabels;
  if (key === "actual_source" && entityType === "kpi") return actualSourceLabelsWithRemoved;
  if (key !== "status") return undefined;
  switch (entityType) {
    case "task":
      return taskStatusLabels;
    case "project":
      return projectStatusLabels;
    case "user":
      return userStatusLabels;
    case "review":
      return reviewLabels;
    default:
      return undefined;
  }
}
